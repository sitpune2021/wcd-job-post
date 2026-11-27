/**
 * HRM Onboarding Routes (Admin)
 * Handles employee onboarding workflows, Excel import, and applicant management
 */

const express = require('express');
const router = express.Router();
const { authenticate } = require('../../../../middleware/auth');
const { hrmFeatureFlag, hrmHierarchy } = require('../../middleware');
const { requireHRMAdminPermission } = require('../../middleware/permissionGuard');
const { applyHRMHierarchyFilter } = hrmHierarchy;
const employeeOnboardingService = require('../../services/employeeOnboardingService');
const ApiResponse = require('../../../../utils/ApiResponse');
const { ApiError } = require('../../../../middleware/errorHandler');
const logger = require('../../../../config/logger');
const { excelUtils } = require('../../utils');
const { generateTemplate, parseExcelFile, upload } = excelUtils;
const adminActionAudit = require('../../services/adminActionAuditService');
const employeeApprovals = require('../../services/employeeChangeApprovalService');

// Apply authentication and hierarchy filter
router.use(authenticate);
router.use(applyHRMHierarchyFilter);

// ==================== APPLICANT LISTS ====================

/**
 * @route GET /api/hrm/admin/onboarding/applicants/excel-imported
 * @desc Get list of applicants onboarded via Excel import
 * @access Admin only
 */
router.get('/applicants/excel-imported', 
  requireHRMAdminPermission(['hrm.onboarding.view', 'hrm.*']), 
  async (req, res, next) => {
  try {
    const filters = {
      district_id: req.query.district_id ? parseInt(req.query.district_id) : undefined,
      scheme_id: req.query.scheme_id ? parseInt(req.query.scheme_id) : undefined,
      onboarding_type: 'excel_import', // Filter for Excel imports only
      page: parseInt(req.query.page) || 1,
      limit: parseInt(req.query.limit) || 50
    };

    // Apply HRM scope filters
    if (req.hrmScope && req.hrmScope.filters) {
      Object.assign(filters, req.hrmScope.filters);
    }

    const result = await employeeOnboardingService.getOnboardedApplicants(filters);
    
    return ApiResponse.success(res, {
      data: result.applications,
      pagination: {
        page: filters.page,
        limit: filters.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / filters.limit),
        hasNext: filters.page < Math.ceil(result.total / filters.limit),
        hasPrev: filters.page > 1
      }
    }, 'Excel imported applicants retrieved successfully');
  } catch (error) {
    next(error);
  }
});

// ==================== EXCEL IMPORT ====================
/**
 * @route POST /api/hrm/admin/onboarding/create-existing
 * @desc Create employee record (manual form)
 * @access Admin only
 */
router.post('/create-existing',
  requireHRMAdminPermission(['hrm.onboarding.create', 'hrm.*']),
  adminActionAudit.requireAuditRemark,
  async (req, res, next) => {
  try {
    const employeeData = req.body;

    // Validate required fields
    const requiredFields = ['district_id', 'post_id', 'full_name', 'email', 'contract_start_date', 'dob', 'gender'];
    for (const field of requiredFields) {
      if (!employeeData[field]) {
        throw ApiError.badRequest(`${field} is required`);
      }
    }

    // Validate scheme_id is provided
    if (!employeeData.scheme_id) {
      throw ApiError.badRequest('Scheme must be provided');
    }

    // Validate password if provided
    if (employeeData.password) {
      if (!employeeData.confirm_password) {
        throw ApiError.badRequest('confirm_password is required when password is provided');
      }
      if (employeeData.password !== employeeData.confirm_password) {
        throw ApiError.badRequest('Password and confirm password do not match');
      }
    }

    const adminId = req.user.admin_id;
    const ipAddress = req.ip;

    await employeeApprovals.assertScope(req.hrmScope, employeeData.district_id, employeeData.scheme_id);
    if (await employeeApprovals.requiresApproval(req)) {
      const request = await employeeApprovals.submit(req, 'CREATE', employeeData);
      return res.status(202).json({ success: true, message: 'Employee creation submitted for approval', data: request });
    }

    const result = await employeeOnboardingService.onboardExistingEmployee(
      employeeData,
      adminId,
      ipAddress
    );

    await adminActionAudit.recordAction(req, {
      entityType: 'HRM_EMPLOYEE',
      entityId: result?.employee?.employee_id || result?.employee_id || null,
      newData: result
    });

    return ApiResponse.success(res, result, 'Employee created successfully');
  } catch (error) {
    logger.error('Onboarding route error:', {
      email: req.body.email,
      error: error.message,
      stack: error.stack
    });
    next(error);
  }
});

// ==================== EXCEL IMPORT/EXPORT ====================

/**
 * @route GET /api/hrm/admin/onboarding/download-template
 * @desc Download Excel template for bulk employee import
 * @access Admin only
 */
router.get('/download-template', 
  requireHRMAdminPermission(['hrm.onboarding.import', 'hrm.*']), 
  async (req, res, next) => {
  try {
    await generateTemplate(res);
  } catch (error) {
    next(error);
  }
});

/**
 * @route POST /api/hrm/admin/onboarding/import-excel
 * @desc Import employees from Excel file
 * @access Admin only
 */
router.post('/import-excel',
  requireHRMAdminPermission(['hrm.onboarding.import', 'hrm.*']),
  upload.single('file'),
  async (req, res, next) => {
  try {
    if (!req.file) {
      throw ApiError.badRequest('Excel file is required');
    }

    // Parse Excel file
    const employees = await parseExcelFile(req.file.buffer);

    // Validate every row before any direct creation or approval request.
    for (const employee of employees) {
      await employeeApprovals.assertScope(req.hrmScope, employee.district_id, employee.scheme_id);
    }

    if (await employeeApprovals.requiresApproval(req)) {
      const db = require('../../../../models');
      const emails = employees.map(employee => String(employee.email).toLowerCase());
      if (new Set(emails).size !== emails.length) {
        throw new ApiError(400, 'Excel contains duplicate employee emails');
      }
      const existing = await db.ApplicantMaster.findOne({
        where: {
          [db.Sequelize.Op.and]: [
            db.Sequelize.where(db.Sequelize.fn('lower', db.Sequelize.col('email')), { [db.Sequelize.Op.in]: emails }),
            { is_deleted: false }
          ]
        }
      });
      if (existing) throw new ApiError(409, 'Excel contains an existing applicant; approval import supports new employees only');
      const requests = await db.sequelize.transaction(async transaction => {
        const created = [];
        for (const employee of employees) {
          created.push(await employeeApprovals.submit(req, 'CREATE', employee, null, transaction));
        }
        return created;
      });
      return res.status(202).json({
        success: true,
        message: `${requests.length} employee changes submitted for approval`,
        data: { requests, count: requests.length }
      });
    }

    // Import employees
    const result = await employeeOnboardingService.bulkImportExistingEmployees(
      employees,
      req.user.admin_id,
      req.ip
    );

    const createdCount = result.success.filter(item => item.action === 'created').length;
    const updatedCount = result.success.filter(item => item.action === 'updated').length;
    
    let message = `Successfully processed ${result.success.length} employees`;
    if (createdCount > 0) message += ` (${createdCount} created`;
    if (updatedCount > 0) message += `${createdCount > 0 ? ', ' : '('}${updatedCount} updated`;
    if (createdCount > 0 || updatedCount > 0) message += ')';
    
    // Enhanced message for failed entries
    if (result.failed.length > 0) {
      message += ` (${result.failed.length} failed)`;
      
      // Add details about failed entries in the response
      const failedDetails = result.failed.map(failed => ({
        email: failed.email,
        error: failed.error
      }));
      
      return ApiResponse.success(res, {
        ...result,
        failedDetails,
        summary: {
          total: result.success.length + result.failed.length,
          created: createdCount,
          updated: updatedCount,
          failed: result.failed.length,
          successRate: Math.round((result.success.length / (result.success.length + result.failed.length)) * 100)
        }
      }, message);
    }

    return ApiResponse.success(res, result, message);
  } catch (error) {
    next(error);
  }
});

// ==================== ONBOARDING ACTIONS ====================

/**
 * @route GET /api/hrm/admin/onboarding/pending-applications
 * @desc Get selected applications pending onboarding (from CRM)
 * @access Admin only
 */
router.get('/pending-applications', 
  requireHRMAdminPermission(['hrm.onboarding.view', 'hrm.*']), 
  async (req, res, next) => {
  try {
    const filters = {
      district_id: req.query.district_id ? parseInt(req.query.district_id) : undefined,
      scheme_id: req.query.scheme_id ? parseInt(req.query.scheme_id) : undefined,
      scheme_type_id: req.query.scheme_type_id ? parseInt(req.query.scheme_type_id) : undefined,
      search: req.query.search || undefined,
      page: parseInt(req.query.page) || 1,
      limit: parseInt(req.query.limit) || 50
    };

    // Apply HRM scope filters
    if (req.hrmScope && req.hrmScope.filters) {
      Object.assign(filters, req.hrmScope.filters);
    }

    const result = await employeeOnboardingService.getPendingSelectedApplicants(filters);
    
    return ApiResponse.success(res, {
      data: result.applications,
      pagination: {
        page: filters.page,
        limit: filters.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / filters.limit),
        hasNext: filters.page < Math.ceil(result.total / filters.limit),
        hasPrev: filters.page > 1
      }
    }, 'Pending applications retrieved successfully');
  } catch (error) {
    next(error);
  }
});

/**
 * @route POST /api/hrm/admin/onboarding/confirm-selected
 * @desc Flow A: Confirm and onboard selected applicant from CRM
 * @access Admin only
 */
router.post('/confirm-selected',
  requireHRMAdminPermission(['hrm.onboarding.confirm', 'hrm.*']),
  adminActionAudit.requireAuditRemark,
  async (req, res, next) => {
  try {
    const { applicant_id, employee_data } = req.body;

    if (!applicant_id) {
      throw ApiError.badRequest('applicant_id is required');
    }

    const adminId = req.user.admin_id;
    const ipAddress = req.ip;

    // The selected application, not just the applicant, determines CHRMS scope.
    await employeeApprovals.submitScopeForSelected(req, applicant_id);

    if (await employeeApprovals.requiresApproval(req)) {
      const request = await employeeApprovals.submit(req, 'SELECTED', req.body);
      return res.status(202).json({ success: true, message: 'Applicant onboarding submitted for approval', data: request });
    }

    const result = await employeeOnboardingService.onboardSelectedApplicant(
      applicant_id,
      employee_data,
      adminId,
      ipAddress
    );

    await adminActionAudit.recordAction(req, {
      entityType: 'HRM_ONBOARDING',
      entityId: applicant_id,
      newData: result
    });

    return ApiResponse.success(res, result, 'Applicant confirmed and onboarded successfully');
  } catch (error) {
    next(error);
  }
});

/**
 * @route POST /api/hrm/admin/onboarding/send-email
 * @desc Flow B: Send onboarding email to selected applicants
 * @access Admin only
 */
router.post('/send-email',
  requireHRMAdminPermission(['hrm.onboarding.email', 'hrm.*']),
  async (req, res, next) => {
  try {
    const { applicant_ids, custom_message, force_resend = false } = req.body;

    // Convert string boolean to actual boolean
    const forceResend = force_resend === true || force_resend === 'true';

    if (!applicant_ids || !Array.isArray(applicant_ids) || applicant_ids.length === 0) {
      throw ApiError.badRequest('applicant_ids array is required');
    }

    const adminId = req.user.admin_id;
    const ipAddress = req.ip;

    const result = await employeeOnboardingService.sendOnboardingEmails(
      applicant_ids,
      custom_message,
      adminId,
      ipAddress,
      req.hrmScope,
      forceResend
    );

    return ApiResponse.success(res, result, 'Onboarding email sent successfully');
  } catch (error) {
    next(error);
  }
});

module.exports = router;
