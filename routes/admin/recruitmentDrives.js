const express = require('express');
const router = express.Router();
const { authenticate, requirePermission, auditLog } = require('../../middleware/auth');
const ApiResponse = require('../../utils/ApiResponse');
const service = require('../../services/recruitmentDriveService');
const { LEGACY_DRIVE_CODE, canSeeLegacyDrive } = require('../../utils/recruitmentVisibility');

router.use(authenticate);

router.get('/', requirePermission([
  'posts.view',
  'applicants.view',
  'applications.view',
  'reports.view',
  'hrm.employees.view',
  'hrm.onboarding.view',
  'hrm.onboarding.create',
  'hrm.*'
]), async (req, res, next) => {
  try {
    return ApiResponse.success(res, await service.listDrives(req.user, req.query.compact === 'true'), 'Recruitment drives retrieved');
  } catch (error) { next(error); }
});

router.get('/current', requirePermission([
  'posts.view',
  'hrm.employees.view',
  'hrm.onboarding.view',
  'hrm.onboarding.create',
  'hrm.*'
]), async (req, res, next) => {
  try {
    const drive = await service.getActiveDrive();
    const visibleDrive = drive?.drive_code === LEGACY_DRIVE_CODE && !canSeeLegacyDrive(req.user) ? null : drive;
    return ApiResponse.success(res, visibleDrive, 'Active recruitment drive retrieved');
  } catch (error) { next(error); }
});

router.post('/', requirePermission('posts.create'), auditLog('CREATE_RECRUITMENT_DRIVE'), async (req, res, next) => {
  try {
    return ApiResponse.created(res, await service.createDrive(req.body, req.user.admin_id), 'Recruitment drive created');
  } catch (error) { next(error); }
});

router.put('/:id', requirePermission('posts.edit'), auditLog('UPDATE_RECRUITMENT_DRIVE'), async (req, res, next) => {
  try {
    return ApiResponse.success(res, await service.updateDrive(req.params.id, req.body, req.user.admin_id), 'Recruitment drive updated');
  } catch (error) { next(error); }
});

router.post('/:id/action', requirePermission('posts.edit'), auditLog('TRANSITION_RECRUITMENT_DRIVE'), async (req, res, next) => {
  try {
    const result = await service.transitionDrive(req.params.id, req.body.action, req.user.admin_id, req.body.remarks);
    return ApiResponse.success(res, result, 'Recruitment drive updated');
  } catch (error) { next(error); }
});

router.post('/:id/clone-posts', requirePermission('posts.create'), auditLog('CLONE_RECRUITMENT_POSTS'), async (req, res, next) => {
  try {
    const result = await service.clonePosts(req.params.id, req.body.post_ids, req.user.admin_id);
    return ApiResponse.created(res, result, `${result.length} posts cloned`);
  } catch (error) { next(error); }
});

module.exports = router;
