const { Op } = require('sequelize');
const { ApiError } = require('../middleware/errorHandler');

const LEGACY_DRIVE_CODE = 'LEGACY-DRIVE';
const LEGACY_PERMISSION = 'recruitment.legacy.view';
const canSeeLegacyDrive = (user) => {
  const roleCode = user?.dataValues?.role_code
    || (typeof user?.role === 'string' ? user.role : user?.role?.role_code)
    || user?.role_code;
  if (roleCode === 'SUPER_ADMIN') return true;
  const permissions = [
    ...(Array.isArray(user?.dataValues?.direct_permissions) ? user.dataValues.direct_permissions : []),
    ...(Array.isArray(user?.dataValues?.permissions) ? user.dataValues.permissions : []),
    ...(Array.isArray(user?.permissions) ? user.permissions : []),
    ...(Array.isArray(user?.role?.permissions)
      ? user.role.permissions.map(grant => typeof grant === 'string' ? grant : grant?.permission_code)
      : [])
  ];
  return permissions.includes(LEGACY_PERMISSION);
};
const assignedDistricts = (user) => {
  const additional = user?.district_ids || user?.dataValues?.district_ids;
  return [...new Set([user?.district_id, ...(Array.isArray(additional) ? additional : [])]
    .map(Number).filter(id => Number.isSafeInteger(id) && id > 0))];
};
const districtScope = (user, requested) => {
  const ids = assignedDistricts(user);
  const selected = parseDriveId(requested);
  if (selected != null && ids.length && !ids.includes(selected)) {
    throw new ApiError(403, 'District is outside your assigned scope');
  }
  return selected == null ? ids : [selected];
};
const districtCondition = (ids) => ids.length === 1 ? ids[0] : { [Op.in]: ids };
const visibleDriveWhere = (user) => canSeeLegacyDrive(user) ? {} : {
  drive_code: { [Op.ne]: LEGACY_DRIVE_CODE }
};

// Use only with fixed SQL aliases/column names, never request data.
const nonLegacyDriveIds = 'SELECT recruitment_drive_id FROM ms_recruitment_drives WHERE drive_code <> :legacyDriveCode';
const nonLegacyDriveCondition = (sequelize) => ({
  [Op.in]: sequelize.literal(`(${nonLegacyDriveIds.replace(':legacyDriveCode', sequelize.escape(LEGACY_DRIVE_CODE))})`)
});

const parseDriveId = (value) => {
  if (value == null || value === '') return null;
  const id = Number(value);
  if (typeof value === 'boolean' || !Number.isSafeInteger(id) || id <= 0 || id > 2147483647) {
    throw new ApiError(400, 'Invalid recruitment drive');
  }
  return id;
};

module.exports = { LEGACY_DRIVE_CODE, canSeeLegacyDrive, visibleDriveWhere, nonLegacyDriveIds, nonLegacyDriveCondition, parseDriveId, assignedDistricts, districtScope, districtCondition };
