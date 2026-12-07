const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const ExcelJS = require('exceljs');
const { Op } = require('sequelize');
const db = require('../../models');
const { ApiError } = require('../../middleware/errorHandler');
const logger = require('../../config/logger');
const applicantService = require('./applicantService');
const reviewService = require('./applicationReviewService');
const { assignedDistricts, canSeeLegacyDrive, parseDriveId } = require('../../utils/recruitmentVisibility');

// PM2 workers on the same host share this private spool, not process memory.
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const spool = path.join(os.tmpdir(), `wcd-recruitment-exports-${hash(__dirname).slice(0, 16)}`);
const jobLifetime = 60 * 60 * 1000;
const generationLimit = 20 * 60 * 1000;
const maxFileBytes = 512 * 1024 * 1024;
const batchSize = 250;
const submittedFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'medium'
});
const idPattern = /^[a-f0-9]{32}$/;
let generating = false;
const scopeKey = (user) => [assignedDistricts(user).sort((a, b) => a - b).join(','), user.scheme_id, user.review_batch_start, user.review_batch_end]
  .map(value => value == null ? '' : String(value)).join(':');

const config = {
  applicants: {
    headers: ['Applicant number', 'Name', 'Email', 'Mobile', 'Profile completion (%)', 'Application count'],
    values: (row) => [row.applicant_no, row.full_name, row.email, row.mobile_no,
      row.profile_completion, Number(row.application_count)]
  },
  applications: {
    headers: ['Application number', 'Applicant name', 'Email', 'Mobile', 'Post', 'District', 'Status', 'Submitted (IST)', 'Qualification', 'Degree', 'Percentage', 'CGPA', 'Organization', 'Designation', 'Experience start date', 'Experience end date', 'Current employment', 'Recorded experience (months)'],
    values: (row) => [row.application_no, row.applicant?.personal?.full_name, row.applicant?.email,
      row.applicant?.mobile_no, row.post?.post_name, row.district?.district_name, row.status,
      row.submitted_at ? submittedFormat.format(new Date(row.submitted_at)) : null]
  }
};
config.review = {
  headers: ['Merit rank', 'Preference', ...config.applications.headers],
  values: (row) => [row.merit?.rank ?? null, row.merit?.preference_rank ?? null,
    ...config.applications.values(row)]
};

const folderFor = (id) => {
  if (typeof id !== 'string' || !idPattern.test(id)) throw new ApiError(404, 'Export not found');
  return path.join(spool, id);
};

const writeJson = async (folder, name, data) => {
  const source = path.join(folder, `${name}.${crypto.randomUUID()}.tmp`);
  await fs.writeFile(source, JSON.stringify(data), { mode: 0o600, flag: 'wx' });
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        await fs.rename(source, path.join(folder, name));
        break;
      } catch (error) {
        // Windows can briefly lock the destination while another worker polls it.
        if (attempt >= 4 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
        await delay(20 * (attempt + 1));
      }
    }
  } finally {
    await fs.rm(source, { force: true });
  }
};

const readJson = async (folder, name) => {
  try {
    return JSON.parse(await fs.readFile(path.join(folder, name), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') throw new ApiError(404, 'Export expired or not found');
    throw error;
  }
};

const cleanup = async () => {
  const entries = await fs.readdir(spool, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  for (const entry of entries) {
    if (!entry.isDirectory() || !idPattern.test(entry.name)) continue;
    const folder = folderFor(entry.name);
    const stat = await fs.stat(folder).catch(() => null);
    if (stat && Date.now() - stat.mtimeMs > jobLifetime) {
      await fs.rm(folder, { recursive: true, force: true });
    }
  }
};
setInterval(() => cleanup().catch(error => logger.warn('Recruitment export cleanup failed', { code: error.code })), 10 * 60 * 1000).unref();

const getRows = async (kind, filters, user, cursor) => {
  if (kind === 'applicants') return applicantService.getApplicants(filters, user, cursor);
  const scope = { ...filters, adminUser: user, limit: batchSize, exportBatch: cursor };
  const result = kind === 'review'
    ? await reviewService.getApplicationsForPost(filters.post_id, scope)
    : await reviewService.getAllApplications(scope);
  return result.applications;
};

// Fetch only records belonging to the already-authorized application batch.
// Page child records too, so unusually large profiles do not grow memory without bound.
const getDetails = async (rows, checkLimits) => {
  const ids = [...new Set(rows.map(row => row.applicant_id).filter(id => id != null))];
  const result = new Map();
  if (!ids.length) return result;
  const specs = [
    { key: 'education', model: db.ApplicantEducation, id: 'education_id',
      attributes: ['education_id', 'applicant_id', 'qualification_level', 'degree_name', 'percentage', 'cgpa', 'passing_year', 'education_level_id'],
      include: [{ model: db.EducationLevel.unscoped(), as: 'educationLevel', attributes: ['level_name', 'display_order'], required: false }],
      better: (a, b) => (Number(a.educationLevel?.display_order || 0) - Number(b.educationLevel?.display_order || 0)) || (Number(a.passing_year || 0) - Number(b.passing_year || 0)) || (a.education_id - b.education_id) },
    { key: 'experience', model: db.ApplicantExperience, id: 'experience_id',
      attributes: ['experience_id', 'applicant_id', 'organization_name', 'designation', 'start_date', 'end_date', 'is_current', 'total_months'],
      better: (a, b) => (Number(Boolean(a.is_current)) - Number(Boolean(b.is_current))) || String(a.end_date || '').localeCompare(String(b.end_date || '')) || String(a.start_date || '').localeCompare(String(b.start_date || '')) || (a.experience_id - b.experience_id) }
  ];
  for (const spec of specs) {
    let afterId = 0;
    for (;;) {
      checkLimits();
      const records = await spec.model.findAll({
        attributes: spec.attributes, include: spec.include || [],
        where: { applicant_id: { [Op.in]: ids }, [spec.id]: { [Op.gt]: afterId } },
        order: [[spec.id, 'ASC']], limit: batchSize
      });
      if (!records.length) break;
      for (const record of records) {
        const key = String(record.applicant_id);
        const summary = result.get(key) || {};
        if (!summary[spec.key] || spec.better(record, summary[spec.key]) > 0) summary[spec.key] = record;
        result.set(key, summary);
      }
      afterId = records[records.length - 1][spec.id];
    }
  }
  return result;
};

const generate = async (folder, job, filters, user) => {
  const filename = path.join(folder, 'export.xlsx');
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    filename, useSharedStrings: false, useStyles: false, zip: { zlib: { level: 1 } }
  });
  // Keep stream errors handled during async DB reads as well as during commit.
  let streamError;
  workbook.stream.on('error', (error) => { streamError = error; });
  const { headers, values } = config[job.kind];
  const cursor = {};
  let sheetNumber = 0;
  let sheetRows;
  let sheet;
  const openSheet = () => {
    sheet = workbook.addWorksheet(`Export ${++sheetNumber}`);
    sheet.columns = headers.map(header => ({ header, width: Math.max(header.length + 2, 19) }));
    sheet.getRow(1).commit();
    sheetRows = 1;
  };
  openSheet();

  try {
    for (;;) {
      if (streamError) throw streamError;
      if (Date.now() - job.startedAt >= generationLimit || workbook.stream.bytesWritten >= maxFileBytes) {
        throw new ApiError(413, 'Export exceeded the processing limit. Select a drive or narrow the filters.');
      }
      const rows = await getRows(job.kind, filters, user, cursor);
      if (rows.length === 0) break;
      const checkLimits = () => {
        if (streamError) throw streamError;
        if (Date.now() - job.startedAt >= generationLimit || workbook.stream.bytesWritten >= maxFileBytes) {
          throw new ApiError(413, 'Export exceeded the processing limit. Select a drive or narrow the filters.');
        }
      };
      const details = job.kind === 'applicants' ? null : await getDetails(rows, checkLimits);
      for (const row of rows) {
        // A single workbook can hold more than one sheet; no ZIP of parts is needed.
        if (sheetRows === 1000000) {
          sheet.commit();
          openSheet();
        }
        const summary = details?.get(String(row.applicant_id)) || {};
        const education = summary.education;
        const experience = summary.experience;
        const extra = details ? [
          education?.educationLevel?.level_name ?? education?.qualification_level, education?.degree_name,
          education?.percentage, education?.cgpa, experience?.organization_name, experience?.designation,
          experience?.start_date, experience?.end_date,
          experience?.is_current == null ? null : (experience.is_current ? 'Yes' : 'No'), experience?.total_months
        ] : [];
        sheet.addRow([...values(row), ...extra]).commit();
        sheetRows += 1;
      }
      const last = rows[rows.length - 1];
      cursor.beforeId = job.kind === 'applicants' ? last.applicant_id : last.application_id;
      job.rows += rows.length;
      await writeJson(folder, 'status.json', job);
    }
    if (streamError) throw streamError;
    sheet.commit();
    await workbook.commit();
    if ((await fs.stat(filename)).size > maxFileBytes) {
      throw new ApiError(413, 'Export exceeded the file size limit. Narrow the filters.');
    }
    job.state = 'ready';
    await writeJson(folder, 'status.json', job);
  } catch (error) {
    workbook.zip.abort();
    workbook.stream.destroy();
    await fs.rm(filename, { force: true }).catch(() => {});
    job.state = 'failed';
    job.message = error instanceof ApiError && error.statusCode < 500 ? error.message : 'Could not create the export.';
    await writeJson(folder, 'status.json', job);
    logger.warn('Recruitment export failed', { kind: job.kind, code: error.code || error.name });
  }
};

const start = async (kind, body, user) => {
  if (generating) throw new ApiError(429, 'An export is being generated. Try again shortly.');
  const filters = {
    search: typeof body.search === 'string' ? body.search.trim().slice(0, 200) : undefined,
    recruitment_drive_id: parseDriveId(body.recruitment_drive_id),
    district_id: parseDriveId(body.district_id),
    post_id: parseDriveId(body.post_id),
    status: typeof body.status === 'string' && /^[A-Z_]+$/.test(body.status) ? body.status : undefined,
    include_inactive: body.include_inactive === false || body.include_inactive === 'false' ? 'false' : undefined,
    all_drives: 'true'
  };
  if (kind === 'review' && !filters.post_id) throw new ApiError(400, 'Post is required');
  generating = true;
  try {
    const id = crypto.randomBytes(16).toString('hex');
    const folder = folderFor(id);
    await fs.mkdir(spool, { recursive: true, mode: 0o700 });
    await fs.mkdir(folder, { mode: 0o700 });
    const job = {
      kind, owner: String(user.admin_id), includesLegacy: canSeeLegacyDrive(user),
      scope: scopeKey(user), startedAt: Date.now(), state: 'running', rows: 0
    };
    await writeJson(folder, 'status.json', job);
    generate(folder, job, filters, user)
      .catch(error => logger.error('Recruitment export worker failed', { kind, code: error.code || error.name }))
      .finally(() => { generating = false; });
    return { id };
  } catch (error) {
    generating = false;
    throw error;
  }
};

const getOwnedJob = async (kind, id, user) => {
  const folder = folderFor(id);
  const job = await readJson(folder, 'status.json');
  if (job.kind !== kind || job.owner !== String(user.admin_id) || job.scope !== scopeKey(user) ||
      (job.includesLegacy && !canSeeLegacyDrive(user)) || Date.now() - job.startedAt > jobLifetime) {
    throw new ApiError(404, 'Export expired or not found');
  }
  return { folder, job };
};

const status = async (kind, id, user) => {
  const { job } = await getOwnedJob(kind, id, user);
  if (job.state === 'running' && Date.now() - job.startedAt > generationLimit) {
    return { state: 'failed', rows: job.rows, message: 'Export was interrupted or timed out.' };
  }
  return { state: job.state, rows: job.rows, message: job.message };
};

const createTicket = async (kind, id, user) => {
  const { folder, job } = await getOwnedJob(kind, id, user);
  if (job.state !== 'ready') throw new ApiError(409, 'Export is not ready');
  const ticket = crypto.randomBytes(32).toString('hex');
  await writeJson(folder, 'ticket.json', { digest: hash(ticket), expiresAt: Date.now() + 60000 });
  return { ticket };
};

const claimDownload = async (id, ticket) => {
  const folder = folderFor(id);
  if (typeof ticket !== 'string' || !/^[a-f0-9]{64}$/.test(ticket)) throw new ApiError(404, 'Export not found');
  const [grant, job] = await Promise.all([readJson(folder, 'ticket.json'), readJson(folder, 'status.json')]);
  if (job.state !== 'ready' || grant.expiresAt <= Date.now() ||
      !crypto.timingSafeEqual(Buffer.from(grant.digest, 'hex'), Buffer.from(hash(ticket), 'hex'))) {
    throw new ApiError(404, 'Export expired or not found');
  }
  try {
    await fs.writeFile(path.join(folder, 'claimed'), '', { mode: 0o600, flag: 'wx' });
  } catch (error) {
    if (error.code === 'EEXIST') throw new ApiError(409, 'Export was already downloaded');
    throw error;
  }
  return { file: path.join(folder, 'export.xlsx'), name: `${job.kind}-${id.slice(0, 8)}.xlsx` };
};

module.exports = { start, status, createTicket, claimDownload };
