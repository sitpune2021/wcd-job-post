const db = require('../../../models');
const { QueryTypes } = require('sequelize');
const logger = require('../../../config/logger');
const { ApiError } = require('../../../middleware/errorHandler');

const AUDIT_ENABLED_KEY = 'chrms_admin_audit_enabled';
const REMARK_REQUIRED_KEY = 'chrms_admin_audit_remark_required';

const settingCache = {
  value: null,
  expiresAt: 0
};

const toPlain = (value) => {
  if (!value) return null;
  if (typeof value.get === 'function') return value.get({ plain: true });
  return value;
};

const cleanRequestData = (body = {}) => {
  if (Array.isArray(body)) return body.map(cleanRequestData);
  if (!body || typeof body !== 'object') return body;
  return Object.fromEntries(Object.entries(body)
    .filter(([key]) => !/password|token|secret|admin_remark|audit_remark/i.test(key))
    .map(([key, value]) => [key, cleanRequestData(value)]));
};

const parseBooleanSetting = (value, fallback = false) => {
  if (value === true || value === false) return value;
  if (typeof value === 'number') {
    if (value === 1) return true;
    if (value === 0) return false;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
    if (['false', '0', 'no', 'off', ''].includes(normalized)) return false;
    try {
      return parseBooleanSetting(JSON.parse(value), fallback);
    } catch (_error) {
      return fallback;
    }
  }
  if (value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, 'value')) {
    return parseBooleanSetting(value.value, fallback);
  }
  return fallback;
};

const getBooleanSetting = async (key, fallback = false) => {
  const setting = await db.PortalSetting.findOne({
    where: { setting_key: key },
    attributes: ['setting_value']
  });

  return parseBooleanSetting(setting?.setting_value, fallback);
};

const getSettings = async ({ forceRefresh = false } = {}) => {
  const now = Date.now();
  if (!forceRefresh && settingCache.value && settingCache.expiresAt > now) {
    return settingCache.value;
  }

  const value = {
    enabled: await getBooleanSetting(AUDIT_ENABLED_KEY, false),
    remarkRequired: await getBooleanSetting(REMARK_REQUIRED_KEY, false)
  };

  settingCache.value = value;
  settingCache.expiresAt = now + 30000;
  return value;
};

const updateSettings = async ({ enabled, remarkRequired }, adminId) => {
  if (typeof enabled !== 'boolean' || typeof remarkRequired !== 'boolean') {
    throw new ApiError(400, 'Audit enabled and remark required must be true or false');
  }

  const upsertSetting = async (key, value, description) => {
    const [setting] = await db.PortalSetting.findOrCreate({
      where: { setting_key: key },
      defaults: {
        setting_value: value,
        description,
        created_by: adminId,
        updated_by: adminId
      }
    });

    await setting.update({
      setting_value: value,
      description,
      updated_by: adminId,
      updated_at: new Date()
    });
  };

  await upsertSetting(AUDIT_ENABLED_KEY, enabled, 'Enable CHRMS admin action audit logging.');
  await upsertSetting(REMARK_REQUIRED_KEY, remarkRequired, 'Require admin remark before CHRMS mutating actions.');

  settingCache.value = null;
  return getSettings({ forceRefresh: true });
};

const extractRemark = (req) => {
  const body = req.body || {};
  return (
    body.admin_remark ||
    body.audit_remark ||
    req.get?.('x-admin-remark') ||
    ''
  ).toString().trim();
};

const getAdminId = (req) => req.user?.admin_id || req.user?.id || null;

const getAdminName = (req) => (
  req.user?.username ||
  req.user?.email ||
  req.user?.full_name ||
  req.user?.name ||
  null
);

const requireAuditRemark = async (req, _res, next) => {
  try {
    const settings = await getSettings({ forceRefresh: true });
    if (!settings.enabled || !settings.remarkRequired) {
      return next();
    }

    if (!extractRemark(req)) {
      throw new ApiError(400, 'Admin remark is required for this CHRMS action');
    }

    return next();
  } catch (error) {
    return next(error);
  }
};

const recordAction = async (req, options = {}) => {
  try {
    const settings = await getSettings({ forceRefresh: true });
    if (!settings.enabled) return null;

    const sql = `
      INSERT INTO ms_hrms_admin_action_audit_logs (
        admin_id, admin_name, action_method, action_url, module_name,
        entity_type, entity_id, remark, request_data, old_data, new_data,
        ip_address, user_agent
      )
      VALUES (
        :adminId, :adminName, :actionMethod, :actionUrl, :moduleName,
        :entityType, :entityId, :remark, CAST(:requestData AS JSONB),
        CAST(:oldData AS JSONB), CAST(:newData AS JSONB),
        CAST(:ipAddress AS INET), :userAgent
      )
      RETURNING audit_id
    `;

    const [rows] = await db.sequelize.query(sql, {
      replacements: {
        adminId: getAdminId(req),
        adminName: getAdminName(req),
        actionMethod: req.method,
        actionUrl: req.originalUrl || req.url,
        moduleName: options.moduleName || 'CHRMS',
        entityType: options.entityType || null,
        entityId: options.entityId !== undefined && options.entityId !== null ? String(options.entityId) : null,
        remark: options.remark || extractRemark(req) || null,
        requestData: JSON.stringify(cleanRequestData(options.requestData || req.body || {})),
        oldData: JSON.stringify(cleanRequestData(toPlain(options.oldData))),
        newData: JSON.stringify(cleanRequestData(toPlain(options.newData))),
        ipAddress: req.ip || null,
        userAgent: req.get?.('user-agent') || null
      }
    });

    return rows?.[0] || null;
  } catch (error) {
    logger.error('CHRMS admin audit log insert failed:', {
      message: error.message,
      path: req.originalUrl || req.url,
      method: req.method
    });
    return null;
  }
};

const listActions = async ({ page = 1, limit = 25, search = '', actionMethod = '', entityType = '' } = {}) => {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 25));
  const conditions = ["a.module_name = 'CHRMS'"];
  const replacements = { limit: safeLimit, offset: (safePage - 1) * safeLimit };
  if (search.trim()) {
    conditions.push(`(a.admin_name ILIKE :search OR a.action_url ILIKE :search OR a.entity_type ILIKE :search
      OR a.remark ILIKE :search OR CAST(a.request_data AS TEXT) ILIKE :search
      OR CAST(a.old_data AS TEXT) ILIKE :search OR CAST(a.new_data AS TEXT) ILIKE :search)`);
    replacements.search = `%${search.trim()}%`;
  }
  if (actionMethod) { conditions.push('a.action_method = :actionMethod'); replacements.actionMethod = actionMethod; }
  if (entityType) { conditions.push('a.entity_type = :entityType'); replacements.entityType = entityType; }
  const where = conditions.join(' AND ');
  const [rows, countRows] = await Promise.all([
    db.sequelize.query(`SELECT a.audit_id, a.admin_id, a.admin_name, a.action_method, a.action_url,
        a.module_name, a.entity_type, a.entity_id, a.remark, a.request_data, a.old_data, a.new_data, a.created_at,
        COALESCE(ep.full_name, ap.full_name) AS employee_name,
        COALESCE(em.email, am.email) AS employee_email
      FROM ms_hrms_admin_action_audit_logs a
      LEFT JOIN ms_employee_master e ON a.entity_type IN ('HRM_EMPLOYEE', 'HRM_EMPLOYEE_CHANGE_REQUEST')
        AND CASE WHEN a.entity_id::text ~ '^[0-9]+$' THEN a.entity_id::text::integer END = e.employee_id
      LEFT JOIN ms_applicant_master em ON em.applicant_id = e.applicant_id
      LEFT JOIN ms_applicant_personal ep ON ep.applicant_id = e.applicant_id
      LEFT JOIN ms_applicant_master am ON a.entity_type = 'HRM_ONBOARDING'
        AND CASE WHEN a.entity_id::text ~ '^[0-9]+$' THEN a.entity_id::text::integer END = am.applicant_id
      LEFT JOIN ms_applicant_personal ap ON ap.applicant_id = am.applicant_id
      WHERE ${where}
      ORDER BY a.audit_id DESC LIMIT :limit OFFSET :offset`, { replacements, type: QueryTypes.SELECT }),
    db.sequelize.query(`SELECT COUNT(*)::integer AS total FROM ms_hrms_admin_action_audit_logs a
      WHERE ${where}`,
      { replacements, type: QueryTypes.SELECT })
  ]);
  return { data: rows, pagination: { page: safePage, limit: safeLimit, total: countRows[0]?.total || 0 } };
};

module.exports = {
  getSettings,
  updateSettings,
  extractRemark,
  requireAuditRemark,
  recordAction,
  listActions
};
