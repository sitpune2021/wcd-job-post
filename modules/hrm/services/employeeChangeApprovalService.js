const db = require('../../../models');
const { QueryTypes, Op } = require('sequelize');
const { ApiError } = require('../../../middleware/errorHandler');
const { canAccessEmployee } = require('../middleware/hrmHierarchy');
const { normalizeMonthlyPay, resolveEmployeeMonthlyPay } = require('../utils/salaryCalculations');
const { hasPermission } = require('../../../utils/permissionRegistry');
const onboarding = require('./employeeOnboardingService');

const SETTING_KEY = 'chrms_employee_approval_enabled';
const TYPES = new Set(['CREATE', 'SELECTED', 'EDIT', 'STATUS']);
const EDIT_FIELDS = new Set([
  'post_id', 'district_id', 'scheme_id', 'contract_start_date', 'contract_end_date',
  'employee_pay', 'is_active', 'employment_status', 'reporting_officer_id'
]);
const PERSONAL_FIELDS = new Set(['full_name', 'email', 'mobile_no', 'dob', 'gender', 'aadhar_no']);
const CREATE_FIELDS = new Set([
  'district_id', 'scheme_id', 'post_id', 'full_name', 'email', 'mobile_no',
  'dob', 'gender', 'contract_start_date', 'contract_end_date', 'employee_pay',
  'recruitment_drive_id', 'reporting_officer_id'
]);

const enabled = async () => {
  const row = await db.PortalSetting.findOne({ where: { setting_key: SETTING_KEY } });
  return row?.setting_value === true;
};

const requiresApproval = async (req) => {
  if (!await enabled()) return false;

  const user = req.user?.dataValues || req.user || {};
  const role = user.role_code || user.role;
  const permissions = Array.isArray(user.permissions) ? user.permissions : [];

  // Approvers and super admins can apply scoped changes directly; keep the
  // self-approval guard for requests that were submitted by non-approvers.
  return role !== 'SUPER_ADMIN' && !hasPermission(permissions, 'hrm.employees.approve');
};

const setEnabled = async (value, adminId) => {
  if (typeof value !== 'boolean') throw new ApiError(400, 'enabled must be true or false');
  const [row] = await db.PortalSetting.findOrCreate({
    where: { setting_key: SETTING_KEY },
    defaults: { setting_value: false, description: 'Require approval for employee changes', created_by: adminId }
  });
  await row.update({ setting_value: value, updated_by: adminId, updated_at: new Date() });
  return value;
};

const pick = (data, allowed) => Object.fromEntries(
  Object.entries(data || {}).filter(([key]) => allowed.has(key))
);

const assertScope = async (scope, districtId, schemeId, transaction) => {
  const scheme = await db.Scheme.findOne({
    where: { scheme_id: Number(schemeId), is_deleted: false },
    attributes: ['scheme_id', 'district_id'], transaction
  });
  if (!scheme || Number(scheme.district_id) !== Number(districtId)) {
    throw new ApiError(400, 'Scheme does not belong to the selected district');
  }
  if (!canAccessEmployee({ district_id: Number(districtId), scheme_id: Number(schemeId) }, scope)) {
    throw new ApiError(403, 'Employee is outside your CHRMS scope');
  }
};

const submitScopeForSelected = async (req, applicantId) => {
  const application = await db.Application.findOne({
    where: { applicant_id: Number(applicantId), status: 'SELECTED', is_deleted: false },
    include: [{ model: db.PostMaster, as: 'post', attributes: ['scheme_id'] }]
  });
  if (!application?.post?.scheme_id) throw new ApiError(409, 'Selected application with a scheme is required');
  await assertScope(req.hrmScope, application.district_id, application.post.scheme_id);
  return application;
};

const submit = async (req, actionType, body, employeeId = null, transaction = null) => {
  if (!TYPES.has(actionType)) throw new ApiError(400, 'Invalid employee change type');
  const requesterId = req.user.admin_id;
  let employee = null;
  let applicantId = null;
  let data;
  if (actionType === 'CREATE') {
    if (body.password || body.confirm_password) {
      throw new ApiError(400, 'Custom passwords cannot be stored in an approval request');
    }
    data = pick(body, CREATE_FIELDS);
    const email = String(data.email || '').trim().toLowerCase();
    if (email) {
      const existingApplicant = await db.ApplicantMaster.findOne({
        where: {
          is_deleted: false,
          [Op.and]: [db.sequelize.where(db.sequelize.fn('LOWER', db.sequelize.col('email')), email)]
        },
        attributes: ['applicant_id'],
        transaction
      });
      if (existingApplicant) {
        throw new ApiError(409, `Email ${email} already exists in applicant records`);
      }

      const [pendingRequest] = await db.sequelize.query(`
        SELECT request_id
        FROM ms_hrm_employee_change_requests
        WHERE status = 'PENDING'
          AND action_type = 'CREATE'
          AND LOWER(requested_data->>'email') = :email
        LIMIT 1
      `, {
        replacements: { email },
        type: QueryTypes.SELECT,
        transaction
      });
      if (pendingRequest) {
        throw new ApiError(409, `An employee approval request for email ${email} is already pending`);
      }
      data.email = email;
    }
  } else if (actionType === 'SELECTED') {
    applicantId = Number(body.applicant_id);
    const application = await submitScopeForSelected(req, applicantId);
    data = {
      applicant_id: applicantId,
      application_id: application.application_id,
      employee_data: pick(body.employee_data, new Set(['contract_start_date', 'contract_end_date', 'employee_pay']))
    };
    data.district_id = application.district_id;
    data.scheme_id = application.post.scheme_id;
  } else {
    employee = await db.EmployeeMaster.findOne({ where: { employee_id: Number(employeeId), is_deleted: false } });
    if (!employee) throw new ApiError(404, 'Employee not found');
    if (!canAccessEmployee(employee, req.hrmScope)) throw new ApiError(403, 'Employee is outside your CHRMS scope');
    data = actionType === 'STATUS'
      ? pick(body, new Set(['is_active']))
      : { ...pick(body, EDIT_FIELDS), personal_info: pick(body.personal_info, PERSONAL_FIELDS) };
    if (actionType === 'STATUS' && typeof data.is_active !== 'boolean') {
      throw new ApiError(400, 'is_active must be true or false');
    }
    if (actionType === 'EDIT' && Object.keys(pick(data, EDIT_FIELDS)).length === 0
      && Object.keys(data.personal_info).length === 0) {
      throw new ApiError(400, 'No data provided for update');
    }
  }
  const districtId = Number(data.district_id || employee?.district_id);
  const schemeId = Number(data.scheme_id || employee?.scheme_id);
  await assertScope(req.hrmScope, districtId, schemeId, transaction);
  const requestedPostId = Number(data.post_id || employee?.post_id);
  if (requestedPostId) {
    const post = await db.PostMaster.findOne({
      where: { post_id: requestedPostId }, attributes: ['post_name'], transaction
    });
    if (post) data.post_name = post.post_name;
  }
  if (actionType === 'EDIT' && (districtId !== Number(employee.district_id) || schemeId !== Number(employee.scheme_id))) {
    await assertScope(req.hrmScope, employee.district_id, employee.scheme_id, transaction);
  }
  let before = null;
  if (employee) {
    before = { ...pick(employee.get({ plain: true }), EDIT_FIELDS), updated_at: employee.updated_at };
    if (actionType === 'EDIT' && data.personal_info && employee.applicant_id) {
      const [master, personal] = await Promise.all([
        db.ApplicantMaster.findOne({ where: { applicant_id: employee.applicant_id }, attributes: ['email', 'mobile_no'] }),
        db.ApplicantPersonal.findOne({ where: { applicant_id: employee.applicant_id }, attributes: [...PERSONAL_FIELDS].filter(field => !['email', 'mobile_no'].includes(field)) })
      ]);
      before.personal_info = { ...master?.get({ plain: true }), ...personal?.get({ plain: true }) };
    }
  }
  const [rows] = await db.sequelize.query(`
    INSERT INTO ms_hrm_employee_change_requests
      (action_type, employee_id, applicant_id, district_id, scheme_id, requested_data, before_data, requested_by)
    VALUES (:actionType, :employeeId, :applicantId, :districtId, :schemeId,
      CAST(:data AS JSONB), CAST(:before AS JSONB), :requesterId)
    RETURNING request_id, status, requested_at
  `, { replacements: {
    actionType, employeeId: employee?.employee_id || null, applicantId,
    districtId, schemeId, data: JSON.stringify(data),
    before: JSON.stringify(before), requesterId
  }, transaction });
  return rows[0];
};

const list = async (status = 'PENDING', page = 1, limit = 20, search = '') => {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const conditions = ['r.status = :status'];
  const replacements = { status, limit: safeLimit, offset: (safePage - 1) * safeLimit };
  if (String(search).trim()) {
    conditions.push(`(r.action_type ILIKE :search OR d.district_name ILIKE :search OR s.scheme_name ILIKE :search
      OR COALESCE(ep.full_name, ap.full_name, r.requested_data->>'full_name') ILIKE :search
      OR COALESCE(em.email, am.email, r.requested_data->>'email') ILIKE :search
      OR CAST(r.requested_data AS TEXT) ILIKE :search)`);
    replacements.search = `%${String(search).trim()}%`;
  }
  const sqlWhere = conditions.join(' AND ');
  const [rows, countRows] = await Promise.all([
    db.sequelize.query(`SELECT r.request_id, r.action_type, r.status, r.employee_id, r.applicant_id,
        r.district_id, d.district_name, r.scheme_id, s.scheme_name, r.requested_data, r.before_data,
        r.requested_by, r.requested_at, r.decided_by, r.decided_at, r.decision_reason, r.applied_employee_id,
        COALESCE(ep.full_name, ap.full_name, r.requested_data->>'full_name') AS employee_name,
        COALESCE(em.email, am.email, r.requested_data->>'email') AS employee_email,
        COALESCE(au.full_name, au.username) AS requested_by_name,
        p.post_name, rd.drive_name AS recruitment_drive_name, current_post.post_name AS current_post_name,
        COALESCE(current_rop.full_name, current_roa.full_name) AS current_reporting_officer_name,
        COALESCE(requested_rop.full_name, requested_roa.full_name) AS requested_reporting_officer_name,
        COALESCE(current_rom.email, requested_rom.email) AS reporting_officer_email
      FROM ms_hrm_employee_change_requests r
      LEFT JOIN ms_district_master d ON d.district_id = r.district_id
      LEFT JOIN ms_schemes s ON s.scheme_id = r.scheme_id
      LEFT JOIN ms_employee_master e ON e.employee_id = r.employee_id
      LEFT JOIN ms_applicant_master em ON em.applicant_id = e.applicant_id
      LEFT JOIN ms_applicant_personal ep ON ep.applicant_id = e.applicant_id
      LEFT JOIN ms_applicant_master am ON am.applicant_id = r.applicant_id
      LEFT JOIN ms_applicant_personal ap ON ap.applicant_id = r.applicant_id
      LEFT JOIN ms_admin_users au ON au.admin_id = r.requested_by
      LEFT JOIN ms_post_master p ON CASE WHEN (r.requested_data->>'post_id') ~ '^[0-9]+$'
        THEN (r.requested_data->>'post_id')::integer ELSE e.post_id END = p.post_id
      LEFT JOIN ms_recruitment_drives rd ON CASE WHEN (r.requested_data->>'recruitment_drive_id') ~ '^[0-9]+$'
        THEN (r.requested_data->>'recruitment_drive_id')::integer END = rd.recruitment_drive_id
      LEFT JOIN ms_post_master current_post ON current_post.post_id = e.post_id
      LEFT JOIN ms_employee_master current_ro ON current_ro.employee_id = e.reporting_officer_id
      LEFT JOIN ms_applicant_master current_rom ON current_rom.applicant_id = current_ro.applicant_id
      LEFT JOIN ms_applicant_personal current_rop ON current_rop.applicant_id = current_ro.applicant_id
      LEFT JOIN ms_admin_users current_roa ON current_roa.admin_id = e.reporting_officer_id
      LEFT JOIN ms_employee_master requested_ro ON requested_ro.employee_id = CASE WHEN (r.requested_data->>'reporting_officer_id') ~ '^[0-9]+$' THEN (r.requested_data->>'reporting_officer_id')::integer END
      LEFT JOIN ms_applicant_master requested_rom ON requested_rom.applicant_id = requested_ro.applicant_id
      LEFT JOIN ms_applicant_personal requested_rop ON requested_rop.applicant_id = requested_ro.applicant_id
      LEFT JOIN ms_admin_users requested_roa ON requested_roa.admin_id = CASE WHEN (r.requested_data->>'reporting_officer_id') ~ '^[0-9]+$' THEN (r.requested_data->>'reporting_officer_id')::integer END
      WHERE ${sqlWhere}
      ORDER BY r.requested_at DESC, r.request_id DESC LIMIT :limit OFFSET :offset`,
    { replacements, type: QueryTypes.SELECT }),
    db.sequelize.query(`SELECT COUNT(*)::integer AS total FROM ms_hrm_employee_change_requests r WHERE ${sqlWhere}`,
      { replacements, type: QueryTypes.SELECT })
  ]);
  return { data: rows, pagination: { page: safePage, limit: safeLimit, total: countRows[0].total } };
};

const applyEdit = async (request, adminId, transaction) => {
  const employee = await db.EmployeeMaster.findOne({
    where: { employee_id: request.employee_id, is_deleted: false }, transaction, lock: transaction.LOCK.UPDATE
  });
  if (!employee) throw new ApiError(409, 'Employee no longer exists');
  if (request.before_data?.updated_at && new Date(request.before_data.updated_at).getTime() !== new Date(employee.updated_at).getTime()) {
    throw new ApiError(409, 'Employee changed after this request was submitted; submit a new request');
  }
  const data = request.requested_data;
  const update = request.action_type === 'STATUS'
    ? { is_active: data.is_active, employment_status: data.is_active ? 'ACTIVE' : 'INACTIVE' }
    : pick(data, EDIT_FIELDS);
  if (data.employee_pay !== undefined) update.employee_pay = normalizeMonthlyPay(data.employee_pay);
  if (update.post_id && data.employee_pay === undefined) {
    const post = await db.PostMaster.findOne({ where: { post_id: update.post_id, is_deleted: false }, transaction });
    if (!post) throw new ApiError(409, 'Selected post no longer exists');
    update.employee_pay = resolveEmployeeMonthlyPay({ employee_pay: null, post }) || null;
  }
  if (update.is_active !== undefined && !update.employment_status) {
    update.employment_status = update.is_active ? 'ACTIVE' : 'INACTIVE';
  }
  if (request.action_type === 'EDIT' && data.personal_info && employee.applicant_id) {
    const personal = pick(data.personal_info, new Set(['full_name', 'dob', 'gender', 'aadhar_no']));
    const master = pick(data.personal_info, new Set(['email', 'mobile_no']));
    if (personal.aadhar_no && !/^\d{12}$/.test(personal.aadhar_no.replace(/\s/g, ''))) {
      throw new ApiError(400, 'Invalid Aadhar number format. Must be 12 digits');
    }
    if (master.mobile_no && !/^[6-9]\d{9}$/.test(master.mobile_no)) {
      throw new ApiError(400, 'Invalid mobile number format. Must be 10 digits starting with 6-9');
    }
    if (personal.dob) {
      const dob = new Date(personal.dob);
      if (Number.isNaN(dob.getTime())) throw new ApiError(400, 'Invalid date of birth');
      const today = new Date();
      personal.age = today.getFullYear() - dob.getFullYear()
        - (today.getMonth() < dob.getMonth() || (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate()) ? 1 : 0);
    }
    for (const [field, value] of Object.entries(master)) {
      if (!value) { delete master[field]; continue; }
      const existing = await db.ApplicantMaster.findOne({
        where: { [field]: value, applicant_id: { [Op.ne]: employee.applicant_id } }, transaction
      });
      if (existing) throw new ApiError(409, `${field === 'email' ? 'Email' : 'Mobile number'} already exists`);
    }
    if (Object.keys(personal).length) await db.ApplicantPersonal.update(personal, { where: { applicant_id: employee.applicant_id }, transaction });
    if (Object.keys(master).length) await db.ApplicantMaster.update(master, { where: { applicant_id: employee.applicant_id }, transaction });
  }
  if (Object.keys(update).length) await employee.update({ ...update, updated_by: adminId }, { transaction });
  return employee.employee_id;
};

const decide = async (req, requestId, decision, reason) => db.sequelize.transaction(async (transaction) => {
  if (!await enabled()) throw new ApiError(409, 'Employee approval is disabled');
  const [request] = await db.sequelize.query(
    'SELECT * FROM ms_hrm_employee_change_requests WHERE request_id = :requestId FOR UPDATE',
    { replacements: { requestId: Number(requestId) }, type: QueryTypes.SELECT, transaction }
  );
  if (!request) throw new ApiError(404, 'Request not found');
  if (request.status !== 'PENDING') throw new ApiError(409, 'Request already decided');
  if (Number(request.requested_by) === Number(req.user.admin_id)) throw new ApiError(403, 'You cannot approve your own request');
  if (!['APPROVED', 'REJECTED'].includes(decision)) throw new ApiError(400, 'Invalid decision');
  if (decision === 'REJECTED' && !String(reason || '').trim()) throw new ApiError(400, 'Rejection reason is required');
  let appliedEmployeeId = null;
  if (decision === 'APPROVED') {
    if (request.action_type === 'CREATE') {
      const result = await onboarding.onboardExistingEmployee(request.requested_data, req.user.admin_id, null, transaction);
      appliedEmployeeId = result.employee.employee_id;
    } else if (request.action_type === 'SELECTED') {
      const result = await onboarding.onboardSelectedApplicant(
        request.applicant_id, request.requested_data.employee_data, req.user.admin_id, null,
        transaction, request.requested_data.application_id
      );
      appliedEmployeeId = result.employee.employee_id;
    } else {
      appliedEmployeeId = await applyEdit(request, req.user.admin_id, transaction);
    }
  }
  await db.sequelize.query(`UPDATE ms_hrm_employee_change_requests
    SET status = :decision, decided_by = :adminId, decided_at = now(),
      decision_reason = :reason, applied_employee_id = :appliedEmployeeId
    WHERE request_id = :requestId`, { replacements: {
    decision, adminId: req.user.admin_id, reason: String(reason || '').trim() || null,
    appliedEmployeeId, requestId: Number(requestId)
  }, transaction });
  return { request_id: request.request_id, status: decision, applied_employee_id: appliedEmployeeId };
});

module.exports = { enabled, requiresApproval, setEnabled, submit, list, decide, assertScope, submitScopeForSelected };
