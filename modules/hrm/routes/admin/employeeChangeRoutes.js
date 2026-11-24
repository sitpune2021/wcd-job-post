const express = require('express');
const router = express.Router();
const { authenticate, requirePermission } = require('../../../../middleware/auth');
const { applyHRMHierarchyFilter } = require('../../middleware/hrmHierarchy');
const ApiResponse = require('../../../../utils/ApiResponse');
const { ApiError } = require('../../../../middleware/errorHandler');
const approvals = require('../../services/employeeChangeApprovalService');
const audit = require('../../services/adminActionAuditService');

router.use(authenticate, applyHRMHierarchyFilter);

router.get('/audit-logs', requirePermission('hrm.audit.view'), async (req, res, next) => {
  try {
    const result = await audit.listActions({
      page: req.query.page, limit: req.query.limit, search: req.query.search || '',
      actionMethod: req.query.action_method || '', entityType: req.query.entity_type || ''
    });
    return ApiResponse.success(res, result, 'CHRMS audit logs retrieved');
  } catch (error) { next(error); }
});

router.get('/settings', requirePermission('hrm.employees.approve'), async (req, res, next) => {
  try {
    return ApiResponse.success(res, { enabled: await approvals.enabled() }, 'Employee approval setting retrieved');
  } catch (error) { next(error); }
});

router.put('/settings', requirePermission('hrm.employees.approve'), async (req, res, next) => {
  try {
    if (!['STATE', 'ALL'].includes(req.hrmScope.level)) throw new ApiError(403, 'Global CHRMS scope required');
    const enabled = await approvals.setEnabled(req.body.enabled, req.user.admin_id);
    return ApiResponse.success(res, { enabled }, 'Employee approval setting updated');
  } catch (error) { next(error); }
});

router.get('/', requirePermission('hrm.employees.approve'), async (req, res, next) => {
  try {
    const status = String(req.query.status || 'PENDING').toUpperCase();
    if (!['PENDING', 'APPROVED', 'REJECTED'].includes(status)) throw new ApiError(400, 'Invalid status');
    const result = await approvals.list(status, req.query.page, req.query.limit, req.query.search || '');
    return ApiResponse.success(res, result, 'Employee change requests retrieved');
  } catch (error) { next(error); }
});

router.post('/:id/decision', requirePermission('hrm.employees.approve'), async (req, res, next) => {
  try {
    const decision = String(req.body.decision || '').toUpperCase();
    const result = await approvals.decide(req, req.params.id, decision, req.body.reason);
    await audit.recordAction(req, {
      entityType: 'HRM_EMPLOYEE_CHANGE_REQUEST', entityId: req.params.id,
      newData: result, remark: req.body.reason || decision
    });
    return ApiResponse.success(res, result, `Employee change ${decision.toLowerCase()}`);
  } catch (error) { next(error); }
});

module.exports = router;
