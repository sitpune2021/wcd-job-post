/**
 * Permission Registry - Matches Exactly What's Used in Routes
 * 
 * This registry defines ONLY the 68 permissions actively used in route files
 * Scanned from: /routes and /modules/hrm/routes
 * Date: 2026-04-07
 * 
 * These permissions match exactly what requirePermission() calls use
 */

const logger = require('../config/logger');

// In-memory registry of all permissions
const permissionRegistry = new Map();

/**
 * Register a permission in the registry
 * @param {Object} permission - Permission object
 */
const registerPermission = (permission) => {
  if (!permission.code || !permission.name) {
    throw new Error('Permission must have code and name');
  }
  
  permissionRegistry.set(permission.code, {
    code: permission.code,
    name: permission.name,
    description: permission.description || permission.name,
    module: permission.module || permission.code.split('.')[0],
    is_active: true,
    created_at: new Date(),
    updated_at: new Date()
  });
};

/**
 * Get all permissions from registry
 */
const getAllPermissions = () => {
  return Array.from(permissionRegistry.values());
};

// ==================== REGISTER EXACTLY USED PERMISSIONS ====================

// Applicants Module (2)
registerPermission({
  code: 'applicants.edit',
  name: 'Edit Applicants',
  description: 'Edit applicant information',
  module: 'applicants'
});

registerPermission({
  code: 'applicants.view',
  name: 'View Applicants',
  description: 'View applicant details',
  module: 'applicants'
});

registerPermission({
  code: 'recruitment.legacy.view',
  name: 'Show Legacy Recruitment Data',
  description: 'Include legacy recruitment drives and records in administrative lists and exports',
  module: 'recruitment'
});

registerPermission({
  code: 'applicants.export',
  name: 'Export Applicants',
  description: 'Download filtered applicant records as Excel',
  module: 'applicants'
});

registerPermission({
  code: 'applications.export',
  name: 'Export Applications',
  description: 'Download filtered applications and post reviews as Excel',
  module: 'applications'
});

// Applications Module (6)
registerPermission({
  code: 'applications.edit',
  name: 'Edit Applications',
  description: 'Edit application details',
  module: 'applications'
});

registerPermission({
  code: 'applications.final_select',
  name: 'Final Select Applications',
  description: 'Final select applications',
  module: 'applications'
});

registerPermission({
  code: 'applications.provisional_select',
  name: 'Provisionally Select Applications',
  description: 'Provisionally select applications',
  module: 'applications'
});

registerPermission({
  code: 'applications.update_status',
  name: 'Update Application Status',
  description: 'Update application status',
  module: 'applications'
});

registerPermission({
  code: 'applications.verify_documents',
  name: 'Verify Application Documents',
  description: 'Verify applicant documents',
  module: 'applications'
});

registerPermission({
  code: 'applications.view',
  name: 'View Applications',
  description: 'View application details',
  module: 'applications'
});

registerPermission({
  code: 'applications.approve',
  name: 'Approve Applications',
  description: 'Approve applications',
  module: 'applications'
});

registerPermission({
  code: 'applications.reject',
  name: 'Reject Applications',
  description: 'Reject applications',
  module: 'applications'
});

// Dashboard Module (1)
registerPermission({
  code: 'dashboard.view',
  name: 'View Dashboard',
  description: 'View dashboard',
  module: 'dashboard'
});

// Masters Module (47)

// Application Statuses
registerPermission({
  code: 'masters.application_statuses.create',
  name: 'Create Application Status',
  description: 'Create application status',
  module: 'masters'
});

registerPermission({
  code: 'masters.application_statuses.delete',
  name: 'Delete Application Status',
  description: 'Delete application status',
  module: 'masters'
});

registerPermission({
  code: 'masters.application_statuses.edit',
  name: 'Edit Application Status',
  description: 'Edit application status',
  module: 'masters'
});

// Banners
registerPermission({
  code: 'masters.banners.create',
  name: 'Create Banner',
  description: 'Create banner',
  module: 'masters'
});

registerPermission({
  code: 'masters.banners.delete',
  name: 'Delete Banner',
  description: 'Delete banner',
  module: 'masters'
});

registerPermission({
  code: 'masters.banners.edit',
  name: 'Edit Banner',
  description: 'Edit banner',
  module: 'masters'
});

registerPermission({
  code: 'masters.banners.view',
  name: 'View Banners',
  description: 'View banners',
  module: 'masters'
});

// Categories
registerPermission({
  code: 'masters.categories.create',
  name: 'Create Category',
  description: 'Create category',
  module: 'masters'
});

registerPermission({
  code: 'masters.categories.delete',
  name: 'Delete Category',
  description: 'Delete category',
  module: 'masters'
});

registerPermission({
  code: 'masters.categories.edit',
  name: 'Edit Category',
  description: 'Edit category',
  module: 'masters'
});

registerPermission({
  code: 'masters.categories.view',
  name: 'View Categories',
  description: 'View categories',
  module: 'masters'
});

// Components
registerPermission({
  code: 'masters.components.create',
  name: 'Create Component',
  description: 'Create component/OSC',
  module: 'masters'
});

registerPermission({
  code: 'masters.components.delete',
  name: 'Delete Component',
  description: 'Delete component/OSC',
  module: 'masters'
});

registerPermission({
  code: 'masters.components.edit',
  name: 'Edit Component',
  description: 'Edit component/OSC',
  module: 'masters'
});

registerPermission({
  code: 'masters.components.view',
  name: 'View Components',
  description: 'View components/OSCs',
  module: 'masters'
});

// Departments
registerPermission({
  code: 'masters.departments.create',
  name: 'Create Department',
  description: 'Create department',
  module: 'masters'
});

registerPermission({
  code: 'masters.departments.delete',
  name: 'Delete Department',
  description: 'Delete department',
  module: 'masters'
});

registerPermission({
  code: 'masters.departments.edit',
  name: 'Edit Department',
  description: 'Edit department',
  module: 'masters'
});

registerPermission({
  code: 'masters.departments.view',
  name: 'View Departments',
  description: 'View departments',
  module: 'masters'
});

// Districts
registerPermission({
  code: 'masters.districts.create',
  name: 'Create District',
  description: 'Create district',
  module: 'masters'
});

registerPermission({
  code: 'masters.districts.delete',
  name: 'Delete District',
  description: 'Delete district',
  module: 'masters'
});

registerPermission({
  code: 'masters.districts.edit',
  name: 'Edit District',
  description: 'Edit district',
  module: 'masters'
});

registerPermission({
  code: 'masters.districts.view',
  name: 'View Districts',
  description: 'View districts',
  module: 'masters'
});

// Document Types
registerPermission({
  code: 'masters.document_types.create',
  name: 'Create Document Type',
  description: 'Create document type',
  module: 'masters'
});

registerPermission({
  code: 'masters.document_types.delete',
  name: 'Delete Document Type',
  description: 'Delete document type',
  module: 'masters'
});

registerPermission({
  code: 'masters.document_types.edit',
  name: 'Edit Document Type',
  description: 'Edit document type',
  module: 'masters'
});

registerPermission({
  code: 'masters.document_types.view',
  name: 'View Document Types',
  description: 'View document types',
  module: 'masters'
});

// Education Levels
registerPermission({
  code: 'masters.education_levels.create',
  name: 'Create Education Level',
  description: 'Create education level',
  module: 'masters'
});

registerPermission({
  code: 'masters.education_levels.delete',
  name: 'Delete Education Level',
  description: 'Delete education level',
  module: 'masters'
});

registerPermission({
  code: 'masters.education_levels.edit',
  name: 'Edit Education Level',
  description: 'Edit education level',
  module: 'masters'
});

registerPermission({
  code: 'masters.education_levels.view',
  name: 'View Education Levels',
  description: 'View education levels',
  module: 'masters'
});

// Hubs
registerPermission({
  code: 'masters.hubs.create',
  name: 'Create Hub',
  description: 'Create hub',
  module: 'masters'
});

registerPermission({
  code: 'masters.hubs.delete',
  name: 'Delete Hub',
  description: 'Delete hub',
  module: 'masters'
});

registerPermission({
  code: 'masters.hubs.edit',
  name: 'Edit Hub',
  description: 'Edit hub',
  module: 'masters'
});

registerPermission({
  code: 'masters.hubs.view',
  name: 'View Hubs',
  description: 'View hubs',
  module: 'masters'
});

// Posts
registerPermission({
  code: 'masters.posts.create',
  name: 'Create Post',
  description: 'Create post',
  module: 'masters'
});

registerPermission({
  code: 'masters.posts.delete',
  name: 'Delete Post',
  description: 'Delete post',
  module: 'masters'
});

registerPermission({
  code: 'masters.posts.edit',
  name: 'Edit Post',
  description: 'Edit post',
  module: 'masters'
});

registerPermission({
  code: 'masters.posts.view',
  name: 'View Posts',
  description: 'View posts',
  module: 'masters'
});

// Skills
registerPermission({
  code: 'masters.skills.create',
  name: 'Create Skill',
  description: 'Create skill',
  module: 'masters'
});

registerPermission({
  code: 'masters.skills.delete',
  name: 'Delete Skill',
  description: 'Delete skill',
  module: 'masters'
});

registerPermission({
  code: 'masters.skills.edit',
  name: 'Edit Skill',
  description: 'Edit skill',
  module: 'masters'
});

registerPermission({
  code: 'masters.skills.view',
  name: 'View Skills',
  description: 'View skills',
  module: 'masters'
});

// Talukas
registerPermission({
  code: 'masters.talukas.create',
  name: 'Create Taluka',
  description: 'Create taluka',
  module: 'masters'
});

registerPermission({
  code: 'masters.talukas.delete',
  name: 'Delete Taluka',
  description: 'Delete taluka',
  module: 'masters'
});

registerPermission({
  code: 'masters.talukas.edit',
  name: 'Edit Taluka',
  description: 'Edit taluka',
  module: 'masters'
});

registerPermission({
  code: 'masters.talukas.view',
  name: 'View Talukas',
  description: 'View talukas',
  module: 'masters'
});

// Permissions Module (4)
registerPermission({
  code: 'permissions.create',
  name: 'Create Permission',
  description: 'Create permission',
  module: 'permissions'
});

registerPermission({
  code: 'permissions.delete',
  name: 'Delete Permission',
  description: 'Delete permission',
  module: 'permissions'
});

registerPermission({
  code: 'permissions.edit',
  name: 'Edit Permission',
  description: 'Edit permission',
  module: 'permissions'
});

registerPermission({
  code: 'permissions.view',
  name: 'View Permissions',
  description: 'View permissions',
  module: 'permissions'
});

// Schemes
registerPermission({
  code: 'masters.schemes.create',
  name: 'Create Scheme',
  description: 'Create scheme',
  module: 'masters'
});

registerPermission({
  code: 'masters.schemes.delete',
  name: 'Delete Scheme',
  description: 'Delete scheme',
  module: 'masters'
});

registerPermission({
  code: 'masters.schemes.edit',
  name: 'Edit Scheme',
  description: 'Edit scheme',
  module: 'masters'
});

registerPermission({
  code: 'masters.schemes.view',
  name: 'View Schemes',
  description: 'View schemes',
  module: 'masters'
});

// Scheme Types
registerPermission({
  code: 'masters.scheme_types.create',
  name: 'Create Scheme Type',
  description: 'Create scheme type',
  module: 'masters'
});

registerPermission({
  code: 'masters.scheme_types.delete',
  name: 'Delete Scheme Type',
  description: 'Delete scheme type',
  module: 'masters'
});

registerPermission({
  code: 'masters.scheme_types.edit',
  name: 'Edit Scheme Type',
  description: 'Edit scheme type',
  module: 'masters'
});

registerPermission({
  code: 'masters.scheme_types.view',
  name: 'View Scheme Types',
  description: 'View scheme types',
  module: 'masters'
});

// Posts Module (6)
registerPermission({
  code: 'posts.close',
  name: 'Close Posts',
  description: 'Close posts',
  module: 'posts'
});

registerPermission({
  code: 'posts.create',
  name: 'Create Post',
  description: 'Create post',
  module: 'posts'
});

registerPermission({
  code: 'posts.delete',
  name: 'Delete Post',
  description: 'Delete post',
  module: 'posts'
});

registerPermission({
  code: 'posts.edit',
  name: 'Edit Post',
  description: 'Edit post',
  module: 'posts'
});

registerPermission({
  code: 'posts.publish',
  name: 'Publish Posts',
  description: 'Publish posts',
  module: 'posts'
});

registerPermission({
  code: 'posts.view',
  name: 'View Posts',
  description: 'View posts',
  module: 'posts'
});

// Reports Module (1)
registerPermission({
  code: 'reports.view',
  name: 'View Reports',
  description: 'View reports',
  module: 'reports'
});

// Roles Module (5)
registerPermission({
  code: 'roles.create',
  name: 'Create Role',
  description: 'Create role',
  module: 'roles'
});

registerPermission({
  code: 'roles.delete',
  name: 'Delete Role',
  description: 'Delete role',
  module: 'roles'
});

registerPermission({
  code: 'roles.edit',
  name: 'Edit Role',
  description: 'Edit role',
  module: 'roles'
});

registerPermission({
  code: 'roles.manage_permissions',
  name: 'Manage Role Permissions',
  description: 'Manage role permissions',
  module: 'roles'
});

registerPermission({
  code: 'roles.view',
  name: 'View Roles',
  description: 'View roles',
  module: 'roles'
});

// HRM Module (15)

// HRM Dashboard
registerPermission({
  code: 'hrm.dashboard.view',
  name: 'View HRM Dashboard',
  description: 'View HRM admin dashboard with statistics',
  module: 'hrm'
});

// HRM Employees
registerPermission({
  code: 'hrm.employees.view',
  name: 'View Employee Records',
  description: 'View employee lists, profiles, and employee details',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.employees.export',
  name: 'Export Employee Records',
  description: 'Download employee records as Excel or PDF',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.employees.approve',
  name: 'Approve Employee Changes',
  description: 'Review and approve or reject scoped employee changes',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.audit.view',
  name: 'View CHRMS Audit Logs',
  description: 'View CHRMS admin action history and recorded changes',
  module: 'hrm'
});

// HRM Onboarding
registerPermission({
  code: 'hrm.onboarding.view',
  name: 'View Onboarding Applications',
  description: 'View pending onboarding applicants and onboarding-related lists',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.onboarding.create',
  name: 'Onboard Employee by Form',
  description: 'Create a new employee by using the manual onboarding form',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.onboarding.import',
  name: 'Import Employees by Excel',
  description: 'Upload employee onboarding data through Excel import and template download',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.onboarding.confirm',
  name: 'Confirm HRM Onboarding',
  description: 'Confirm and onboard selected applicants from CRM',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.onboarding.email',
  name: 'Send HRM Onboarding Email',
  description: 'Send onboarding emails to employees',
  module: 'hrm'
});

// HRM Attendance
registerPermission({
  code: 'hrm.attendance.view',
  name: 'View HRM Attendance',
  description: 'View attendance records and summaries',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.attendance.manage',
  name: 'Manage HRM Attendance',
  description: 'Mark and update attendance records',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.attendance.bulk_upload',
  name: 'Upload Bulk Attendance Sheet',
  description: 'Upload attendance through the bulk attendance Excel flow',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.attendance.bulk_approve',
  name: 'Review Bulk Attendance Uploads',
  description: 'Approve or reject submitted bulk attendance uploads',
  module: 'hrm'
});

// HRM Leave
registerPermission({
  code: 'hrm.leave.view',
  name: 'View HRM Leave',
  description: 'View leave applications and summaries',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.leave.manage',
  name: 'Manage HRM Leave',
  description: 'Approve or reject leave applications',
  module: 'hrm'
});

// HRM Calendar/Holidays
registerPermission({
  code: 'hrm.calendar.manage',
  name: 'Manage HRM Calendar',
  description: 'Manage holidays and calendar settings',
  module: 'hrm'
});

// HRM Settings
registerPermission({
  code: 'hrm.settings.view',
  name: 'View HRM Settings',
  description: 'View HRM system settings and configurations',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.settings.edit',
  name: 'Edit HRM Settings',
  description: 'Edit HRM system settings and configurations',
  module: 'hrm'
});

registerPermission({
  code: 'portal.settings.view',
  name: 'View Portal Settings',
  description: 'View applicant portal settings',
  module: 'portal'
});

registerPermission({
  code: 'portal.settings.edit',
  name: 'Edit Portal Settings',
  description: 'Edit applicant portal settings',
  module: 'portal'
});

// HRM Performance
registerPermission({
  code: 'hrm.performance.view',
  name: 'View HRM Performance',
  description: 'View staff performance reviews and summaries',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.performance.manage',
  name: 'Manage HRM Performance',
  description: 'Submit appraiser reviews for employees',
  module: 'hrm'
});

// HRM Reports
registerPermission({
  code: 'hrm.reports.view',
  name: 'View HRM Reports',
  description: 'View monthly reports and summaries',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.reports.manage',
  name: 'Manage HRM Reports',
  description: 'Review and approve/reject monthly reports',
  module: 'hrm'
});

// HRM Payroll
registerPermission({
  code: 'hrm.payroll.view',
  name: 'View HRM Payroll',
  description: 'View payroll calculations and payslips',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.payroll.manage',
  name: 'Manage HRM Payroll',
  description: 'Generate payroll and mark payroll cycles as paid',
  module: 'hrm'
});

// HRM Weekly Off Claims
registerPermission({
  code: 'hrm.weekly_off.view',
  name: 'View Weekly Off Claims',
  description: 'View employee weekly off claims and history',
  module: 'hrm'
});

registerPermission({
  code: 'hrm.weekly_off.manage',
  name: 'Manage Weekly Off Claims',
  description: 'Approve employee weekly off claims',
  module: 'hrm'
});

// HRM Wildcard (for full HRM access)
registerPermission({
  code: 'hrm.*',
  name: 'Full HRM Access',
  description: 'Full access to all HRM features',
  module: 'hrm'
});

// Users Module (6)
registerPermission({
  code: 'users.assign_roles',
  name: 'Assign Roles to Users',
  description: 'Assign roles to users',
  module: 'users'
});

registerPermission({
  code: 'users.create',
  name: 'Create User',
  description: 'Create user',
  module: 'users'
});

registerPermission({
  code: 'users.delete',
  name: 'Delete User',
  description: 'Delete user',
  module: 'users'
});

registerPermission({
  code: 'users.edit',
  name: 'Edit User',
  description: 'Edit user',
  module: 'users'
});

registerPermission({
  code: 'users.reset_password',
  name: 'Reset User Password',
  description: 'Reset user password',
  module: 'users'
});

registerPermission({
  code: 'users.view',
  name: 'View Users',
  description: 'View users',
  module: 'users'
});

// ==================== PERMISSION HELPER FUNCTIONS ====================

/**
 * Check if user has a specific permission (with wildcard support)
 * @param {Array} userPermissions - User's permissions array
 * @param {string} requiredPermission - Required permission to check
 * @returns {boolean} - Whether user has the permission
 */
const hasPermission = (userPermissions, requiredPermission) => {
  if (!userPermissions || !requiredPermission) {
    return false;
  }
  
  // Check for wildcard permission
  if (userPermissions.includes('*')) {
    return true;
  }
  
  // Check for exact match
  if (userPermissions.includes(requiredPermission)) {
    return true;
  }
  
  // Check for wildcard patterns (e.g., 'masters.*' matches 'masters.view')
  const wildcardPermissions = userPermissions.filter(p => p.endsWith('.*'));
  for (const wildcard of wildcardPermissions) {
    const prefix = wildcard.slice(0, -2); // Remove '.*' from end
    if (requiredPermission.startsWith(prefix + '.')) {
      return true;
    }
  }
  
  return false;
};

/**
 * Check if user has any of the required permissions
 * @param {Array} userPermissions - User's permissions array
 * @param {Array} requiredPermissions - Array of required permissions (OR logic)
 * @returns {boolean} - Whether user has at least one of the required permissions
 */
const hasAnyPermission = (userPermissions, requiredPermissions) => {
  if (!userPermissions || !requiredPermissions || requiredPermissions.length === 0) {
    return false;
  }
  
  // Check if user has wildcard permission
  if (userPermissions.includes('*')) {
    return true;
  }
  
  // Check each required permission
  return requiredPermissions.some(permission => hasPermission(userPermissions, permission));
};

// ==================== DATABASE SYNC ====================

/**
 * Sync permissions to database
 * @param {Object} sequelize - Sequelize instance
 * @returns {Object} Sync result with counts
 */
const syncToDatabase = async (sequelize) => {
  try {
    const { Permission } = sequelize.models;
    const permissions = getAllPermissions();
    
    let created = 0;
    let updated = 0;
    let skipped = 0;
    
    // Process permissions one by one without transaction to avoid conflicts
    for (const permission of permissions) {
      try {
        const [dbPermission, isNew] = await Permission.findOrCreate({
          where: { permission_code: permission.code },
          defaults: {
            permission_code: permission.code,
            permission_name: permission.name,
            description: permission.description,
            module: permission.module,
            is_active: true
          }
        });
        
        if (isNew) {
          created++;
        } else if (dbPermission.permission_name !== permission.name ||
                   dbPermission.description !== permission.description || 
                   dbPermission.module !== permission.module) {
          await dbPermission.update({
            permission_name: permission.name,
            description: permission.description,
            module: permission.module,
            is_active: true
          });
          updated++;
        } else {
          skipped++;
        }
      } catch (error) {
        // Log error for individual permission but continue with others
        logger.warn(`Failed to sync permission ${permission.code}:`, error.message);
        skipped++;
      }
    }
    
    logger.info(`Permission sync complete: ${created} created, ${updated} updated, ${skipped} skipped`);
    return { created, updated, skipped, total: permissions.length };
  } catch (error) {
    logger.error('Error syncing permissions to database:', error);
    throw error;
  }
};

module.exports = {
  registerPermission,
  getAllPermissions,
  syncToDatabase,
  permissionRegistry,
  hasPermission,
  hasAnyPermission
};
