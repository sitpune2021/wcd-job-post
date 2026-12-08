/**
 * Public Master Data Routes
 * These endpoints provide read-only access to master data for applicant portal
 * No authentication required for basic lookups
 */
const express = require("express");
const router = express.Router();

router.get("/recruitment-drive/current", async (_req, res, next) => {
  try {
    const recruitmentDriveService = require("../services/recruitmentDriveService");
    const drive = await recruitmentDriveService.getActiveDrive();
    const now = new Date();
    const registrationControlEnabled = await recruitmentDriveService.followsRegistrationWindow();
    const registrationAvailable = !registrationControlEnabled || Boolean(
      drive &&
      drive.status === "OPEN" &&
      drive.registration_open &&
      (!drive.registration_start_at || now >= new Date(drive.registration_start_at)) &&
      (!drive.registration_end_at || now <= new Date(drive.registration_end_at))
    );
    const applicationsAvailable = Boolean(
      drive &&
      drive.status === "OPEN" &&
      drive.applications_open &&
      (!drive.application_start_at || now >= new Date(drive.application_start_at)) &&
      (!drive.application_end_at || now <= new Date(drive.application_end_at))
    );
    return res.status(200).json({
      success: true,
      data: {
        registration_control_enabled: registrationControlEnabled,
        registration_available: registrationAvailable,
        applications_available: applicationsAvailable,
        ...(drive ? {
            recruitment_drive_id: drive.recruitment_drive_id,
            drive_code: drive.drive_code,
            drive_name: drive.drive_name,
            status: drive.status,
            registration_open: drive.registration_open,
            applications_open: drive.applications_open,
            application_start_at: drive.application_start_at,
            application_end_at: drive.application_end_at,
          } : {}),
      },
    });
  } catch (error) {
    next(error);
  }
});
const db = require("../models");
const { ApiError } = require("../middleware/errorHandler");
const ApiResponse = require("../utils/ApiResponse");
const { Op } = require("sequelize");
const {
  sendPdfFromHtml,
  buildSimpleReportHtml,
  sanitizeFileName,
} = require("../utils/reportExport");

router.get("/posts/:postId/published-merit", async (req, res, next) => {
  try {
    const result =
      await require("../services/meritListService").getPublishedMeritList(
        parseInt(req.params.postId),
      );
    return ApiResponse.success(res, result, "Published merit list retrieved");
  } catch (error) {
    next(error);
  }
});

router.get("/posts/:postId/published-merit.pdf", async (req, res, next) => {
  try {
    const result =
      await require("../services/meritListService").getPublishedMeritList(
        parseInt(req.params.postId),
      );
    const rows = result.meritList.map((item) => ({
      // rank: item.rank,
      application_no: item.application?.application_no || "",
      applicant_name: item.application?.applicant?.personal?.full_name || "",
      applied_date: item.application?.submitted_at
        ? new Date(item.application.submitted_at).toLocaleDateString("en-GB", {
            timeZone: "Asia/Kolkata",
          })
        : "",
    }));
    const title = `Published Merit List - ${result.post?.post_name || result.post?.post_code || req.params.postId}`;
    const html = buildSimpleReportHtml(
      title,
      [
        // { key: 'rank', header: 'Rank', width: 10 },
        { key: "application_no", header: "Application No.", width: 30 },
        { key: "applicant_name", header: "Applicant Name", width: 35 },
        { key: "applied_date", header: "Applied Date", width: 25 },
      ],
      rows,
    );
    return sendPdfFromHtml(res, sanitizeFileName(title), html, {
      inline: true,
    });
  } catch (error) {
    next(error);
  }
});

// ==================== EDUCATION LEVELS ====================

/**
 * @route GET /api/v1/public/education-levels
 * @desc Get all education levels for dropdown
 * @access Public
 */
router.get("/education-levels", async (req, res, next) => {
  try {
    const levels = await db.EducationLevel.findAll({
      where: { is_active: true },
      attributes: [
        "level_id",
        "doc_type_id",
        "level_code",
        "level_name",
        "level_name_mr",
        "level_category",
        "display_order",
      ],
      include: [
        {
          model: db.DocumentType,
          as: "documentType",
          required: false,
          attributes: [
            "doc_type_id",
            "doc_type_code",
            "doc_type_name",
            "doc_type_name_mr",
          ],
        },
      ],
      order: [["display_order", "ASC"]],
    });

    const result = levels.map((l) => {
      const row = l.toJSON();
      return {
        ...row,
        documentType: undefined,
        doc_type_code: row.documentType?.doc_type_code || null,
        doc_type_name: row.documentType?.doc_type_name || null,
        doc_type_name_mr: row.documentType?.doc_type_name_mr || null,
      };
    });

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

/**
 * @route GET /api/v1/public/education-levels/grouped
 * @desc Get education levels grouped by category
 * @access Public
 */
router.get("/education-levels/grouped", async (req, res, next) => {
  try {
    const levels = await db.EducationLevel.findAll({
      where: { is_active: true },
      attributes: [
        "level_id",
        "doc_type_id",
        "level_code",
        "level_name",
        "level_name_mr",
        "level_category",
        "display_order",
      ],
      include: [
        {
          model: db.DocumentType,
          as: "documentType",
          required: false,
          attributes: [
            "doc_type_id",
            "doc_type_code",
            "doc_type_name",
            "doc_type_name_mr",
          ],
        },
      ],
      order: [["display_order", "ASC"]],
    });

    // Group by category
    const grouped = levels.reduce((acc, level) => {
      const row = level.toJSON();
      const category = row.level_category || "Other";
      if (!acc[category]) {
        acc[category] = [];
      }
      acc[category].push({
        ...row,
        documentType: undefined,
        doc_type_code: row.documentType?.doc_type_code || null,
        doc_type_name: row.documentType?.doc_type_name || null,
        doc_type_name_mr: row.documentType?.doc_type_name_mr || null,
      });
      return acc;
    }, {});

    res.status(200).json(grouped);
  } catch (error) {
    next(error);
  }
});

// ==================== EXPERIENCE DOMAINS ====================

/**
 * @route GET /api/v1/public/experience-domains
 * @desc Get all experience domains for dropdown
 * @access Public
 */
router.get("/experience-domains", async (req, res, next) => {
  try {
    const lang = (req.query.lang || "en").toLowerCase();

    const domains = await db.ExperienceDomain.findAll({
      where: { is_active: true },
      attributes: [
        "id",
        "doc_type_id",
        "domain_code",
        "domain_name",
        "domain_name_mr",
        "description",
        "description_mr",
        "display_order",
      ],
      include: [
        {
          model: db.DocumentType,
          as: "documentType",
          required: false,
          attributes: [
            "doc_type_id",
            "doc_type_code",
            "doc_type_name",
            "doc_type_name_mr",
          ],
        },
      ],
      order: [["display_order", "ASC"]],
    });

    const result = domains.map((d) => {
      const row = d.toJSON();
      const localizedName =
        lang === "mr" && row.domain_name_mr
          ? row.domain_name_mr
          : row.domain_name;
      const localizedDescription =
        lang === "mr" && row.description_mr
          ? row.description_mr
          : row.description;

      const localizedDocTypeName =
        lang === "mr" && row.documentType?.doc_type_name_mr
          ? row.documentType.doc_type_name_mr
          : row.documentType?.doc_type_name;

      return {
        ...row,
        documentType: undefined,
        domain_id: row.id,
        domain_name_localized: localizedName,
        description_localized: localizedDescription,
        doc_type_code: row.documentType?.doc_type_code || null,
        doc_type_name: row.documentType?.doc_type_name || null,
        doc_type_name_mr: row.documentType?.doc_type_name_mr || null,
        doc_type_name_localized: localizedDocTypeName || null,
      };
    });

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

// ==================== STREAM GROUPS ====================

/**
 * @route GET /api/v1/public/stream-groups
 * @desc Get all stream groups for dropdown
 * @access Public
 */
router.get("/stream-groups", async (req, res, next) => {
  try {
    const groups = await db.StreamGroup.findAll({
      where: { is_active: true },
      attributes: [
        "id",
        "group_code",
        "group_name",
        "group_name_mr",
        "streams",
        "display_order",
      ],
      order: [["display_order", "ASC"]],
    });
    res.status(200).json(groups);
  } catch (error) {
    next(error);
  }
});

// ==================== DISTRICTS & TALUKAS ====================

/**
 * @route GET /api/v1/public/districts
 * @desc Get all districts for dropdown
 * @access Public
 */
router.get("/districts", async (req, res, next) => {
  try {
    const districts = await db.DistrictMaster.findAll({
      where: { is_active: true },
      attributes: ["district_id", "district_name", "district_name_mr"],
      order: [["district_name", "ASC"]],
    });
    res.status(200).json(districts);
  } catch (error) {
    next(error);
  }
});

/**
 * @route GET /api/v1/public/districts/:districtId/talukas
 * @desc Get talukas for a district
 * @access Public
 */
router.get("/districts/:districtId/talukas", async (req, res, next) => {
  try {
    const talukas = await db.TalukaMaster.findAll({
      where: {
        district_id: req.params.districtId,
        is_active: true,
      },
      attributes: ["taluka_id", "taluka_name", "taluka_name_mr"],
      order: [["taluka_name", "ASC"]],
    });
    res.status(200).json(talukas);
  } catch (error) {
    next(error);
  }
});

/**
 * @route GET /api/v1/public/district-posts
 * @desc Get all non-deleted districts with count of active posts in each district
 * @access Public
 */
router.get("/district-posts", async (req, res, next) => {
  try {
    const page =
      parseInt(req.query.page, 10) > 0 ? parseInt(req.query.page, 10) : 1;
    const limit =
      parseInt(req.query.limit, 10) > 0 ? parseInt(req.query.limit, 10) : 20;
    const offset = (page - 1) * limit;

    const recruitmentDriveService = require("../services/recruitmentDriveService");
    const drive = await recruitmentDriveService.getActiveDrive();
    const now = new Date();
    const applicationsAvailable = Boolean(
      drive &&
      drive.status === "OPEN" &&
      drive.applications_open &&
      (!drive.application_start_at || now >= new Date(drive.application_start_at)) &&
      (!drive.application_end_at || now <= new Date(drive.application_end_at))
    );
    if (!applicationsAvailable) {
      return ApiResponse.paginated(res, [], {
        total: 0, page, limit, totalPages: 0,
      }, "District post counts retrieved successfully");
    }

    const postCounts = await db.PostMaster.findAll({
      where: {
        recruitment_drive_id: drive.recruitment_drive_id,
        is_active: true,
        is_closed: false,
        is_deleted: false,
      },
      attributes: [
        "district_id",
        [db.sequelize.fn("COUNT", db.sequelize.col("*")), "post_count"],
      ],
      group: ["district_id"],
    });

    const countMap = postCounts.reduce((acc, row) => {
      const json = row.toJSON();
      acc[json.district_id || 0] = parseInt(json.post_count, 10);
      return acc;
    }, {});

    // Fetch districts (non-deleted, active)
    const districts = await db.DistrictMaster.findAll({
      where: { is_active: true, is_deleted: false },
      attributes: ["district_id", "district_name", "district_name_mr"],
      order: [["district_name", "ASC"]],
    });

    const result = districts.map((d) => {
      const row = d.toJSON();
      const districtId = row.district_id || 0;
      return {
        ...row,
        post_count: countMap[districtId] || 0,
      };
    });

    // Filter districts with post_count > 0
    const filteredResult = result.filter((d) => d.post_count > 0);

    // Apply pagination
    const total = filteredResult.length;
    const paginatedData = filteredResult.slice(offset, offset + limit);

    ApiResponse.paginated(
      res,
      paginatedData,
      {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      "District post counts retrieved successfully",
    );
  } catch (error) {
    next(error);
  }
});

// ==================== DOCUMENT TYPES ====================

/**
 * @route GET /api/v1/public/document-types
 * @desc Get all document types for upload
 * @access Public
 */
router.get("/document-types", async (req, res, next) => {
  try {
    const docTypes = await db.DocumentType.findAll({
      where: { is_active: true },
      attributes: [
        "doc_type_id",
        "doc_code",
        "doc_type_name",
        "doc_type_name_mr",
        "description",
        "is_mandatory",
        "allowed_file_types",
        "max_file_size_mb",
        "multiple_files_allowed",
        "display_order",
      ],
      order: [["display_order", "ASC"]],
    });
    res.status(200).json(
      docTypes.map((d) => {
        const row = d.toJSON();
        return {
          ...row,
          is_mandatory_for_all: row.is_mandatory,
        };
      }),
    );
  } catch (error) {
    next(error);
  }
});

// ==================== SCHEMES & POSTS ====================

/**
 * @route GET /api/v1/public/schemes
 * @desc Get all schemes
 * @access Public
 */
router.get("/schemes", async (req, res, next) => {
  try {
    const schemes = await db.Scheme.findAll({
      where: { is_active: true },
      attributes: [
        "scheme_id",
        "scheme_code",
        "scheme_name",
        "scheme_name_mr",
        "description",
      ],
      include: [
        {
          model: db.SchemeType,
          as: "schemeType",
          attributes: ["scheme_type_id", "scheme_code", "scheme_name"],
          required: true,
        },
      ],
      order: [["scheme_id", "ASC"]],
    });
    res.status(200).json(schemes);
  } catch (error) {
    next(error);
  }
});

/**
 * @route GET /api/v1/public/posts
 * @desc Get all active posts with basic info
 * @access Public
 */
router.get("/posts", async (req, res, next) => {
  try {
    const activeDrive =
      await require("../services/recruitmentDriveService").getActiveDrive();
    const { scheme_id, district_id, search } = req.query;
    const page =
      parseInt(req.query.page, 10) > 0 ? parseInt(req.query.page, 10) : 1;
    const limit =
      parseInt(req.query.limit, 10) > 0 ? parseInt(req.query.limit, 10) : 20;
    const offset = (page - 1) * limit;

    const now = new Date();
    if (!activeDrive || activeDrive.status !== "OPEN" || !activeDrive.applications_open ||
      (activeDrive.application_start_at && now < new Date(activeDrive.application_start_at)) ||
      (activeDrive.application_end_at && now > new Date(activeDrive.application_end_at))) {
      return res.json({
        success: true,
        message: "Posts retrieved successfully",
        data: { posts: [], pagination: { page, limit, total: 0, totalPages: 0 } },
      });
    }

    const today = new Date(now.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
    const where = {
      is_active: true,
      is_deleted: false,
      is_closed: { [Op.not]: true },
      recruitment_drive_id: activeDrive.recruitment_drive_id,
      [Op.and]: [
        { [Op.or]: [{ opening_date: null }, { opening_date: { [Op.lte]: today } }] },
        { [Op.or]: [{ closing_date: null }, { closing_date: { [Op.gte]: today } }] },
      ],
    };

    if (scheme_id) {
      where.scheme_id = scheme_id;
    }
    if (district_id) {
      where.district_id = district_id;
    }

    const searchFilter = search
      ? {
          [Op.or]: [
            { post_name: { [Op.iLike]: `%${search}%` } },
            { post_name_mr: { [Op.iLike]: `%${search}%` } },
            { "$district.district_name$": { [Op.iLike]: `%${search}%` } },
            { "$district.district_name_mr$": { [Op.iLike]: `%${search}%` } },
            { "$scheme.scheme_name$": { [Op.iLike]: `%${search}%` } },
            { "$scheme.scheme_name_mr$": { [Op.iLike]: `%${search}%` } },
            { "$scheme.scheme_code$": { [Op.iLike]: `%${search}%` } },
            {
              "$scheme.schemeType.scheme_code$": { [Op.iLike]: `%${search}%` },
            },
            { "$minEducationLevel.level_name$": { [Op.iLike]: `%${search}%` } },
            {
              "$minEducationLevel.level_name_mr$": {
                [Op.iLike]: `%${search}%`,
              },
            },
            { "$maxEducationLevel.level_name$": { [Op.iLike]: `%${search}%` } },
            {
              "$maxEducationLevel.level_name_mr$": {
                [Op.iLike]: `%${search}%`,
              },
            },
          ],
        }
      : {};

    const { rows: posts, count: total } = await db.PostMaster.findAndCountAll({
      where: { ...where, ...searchFilter },
      attributes: [
        "post_id",
        "post_code",
        "post_name",
        "post_name_mr",
        "description",
        "description_mr",
        "min_age",
        "max_age",
        "female_only",
        "male_only",
        "min_experience_months",
        "education_text",
        "display_order",
        "opening_date",
        "closing_date",
        "total_positions",
        "filled_positions",
        "district_specific",
        "is_state_level",
        "is_active",
        "created_at",
        "updated_at",
        "min_education_level_id",
        "max_education_level_id",
        "scheme_id",
        "district_id",
      ],
      include: [
        {
          model: db.Scheme,
          as: "scheme",
          required: true,
          attributes: [
            "scheme_id",
            "scheme_code",
            "scheme_name",
            "scheme_name_mr",
          ],
          include: [
            {
              model: db.SchemeType,
              as: "schemeType",
              attributes: ["scheme_type_id", "scheme_code", "scheme_name"],
              required: true,
            },
          ],
        },
        {
          model: db.DistrictMaster,
          as: "district",
          attributes: ["district_id", "district_name", "district_name_mr"],
        },
        {
          model: db.EducationLevel,
          as: "minEducationLevel",
          attributes: ["level_id", "level_code", "level_name", "level_name_mr"],
          required: false,
        },
        {
          model: db.EducationLevel,
          as: "maxEducationLevel",
          attributes: ["level_id", "level_code", "level_name", "level_name_mr"],
          required: false,
        },
      ],
      order: [
        ["scheme_id", "ASC"],
        ["display_order", "ASC"],
        ["post_id", "ASC"],
      ],
      limit,
      offset,
    });

    const formatted = posts.map((p) => {
      const row = p.toJSON();
      const { experience_text, ...rest } = row;
      const minExperienceMonths = row.min_experience_months ?? 0;
      return {
        ...rest,
        is_open: true,
        min_experience_months: minExperienceMonths,
        post_name_en: row.post_name,
        post_name_mr: row.post_name_mr,
        description_en: row.description,
        description_mr: row.description_mr,
        female_only: row.female_only,
        male_only: row.male_only,
        scheme_id: row.scheme?.scheme_id || row.scheme_id || null,
        scheme_code: row.scheme?.scheme_code || null,
        scheme_name: row.scheme?.scheme_name || null,
        scheme_name_en: row.scheme?.scheme_name || null,
        scheme_name_mr: row.scheme?.scheme_name_mr || null,
        scheme_type: row.scheme?.schemeType?.scheme_code || null,
        district_id: row.district?.district_id || row.district_id || null,
        district_name: row.district?.district_name || null,
        district_name_en: row.district?.district_name || null,
        district_name_mr: row.district?.district_name_mr || null,
        min_education: row.minEducationLevel
          ? {
              level_id: row.minEducationLevel.level_id,
              level_name: row.minEducationLevel.level_name,
              level_name_en: row.minEducationLevel.level_name,
              level_name_mr: row.minEducationLevel.level_name_mr,
            }
          : null,
        max_education: row.maxEducationLevel
          ? {
              level_id: row.maxEducationLevel.level_id,
              level_name: row.maxEducationLevel.level_name,
              level_name_en: row.maxEducationLevel.level_name,
              level_name_mr: row.maxEducationLevel.level_name_mr,
            }
          : null,
        available_positions: Math.max(
          0,
          (row.total_positions || 0) - (row.filled_positions || 0),
        ),
        district: row.district || null,
        scheme: row.scheme || null,
      };
    });

    res.status(200).json({
      success: true,
      message: "Posts retrieved successfully",
      data: {
        posts: formatted,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route GET /api/v1/public/posts/:postId
 * @desc Get post details with requirements
 * @access Public
 */
router.get("/posts/:postId", async (req, res, next) => {
  try {
    const activeDrive =
      await require("../services/recruitmentDriveService").getActiveDrive();
    const post = await db.PostMaster.findOne({
      where: {
        post_id: req.params.postId,
        is_deleted: false,
        ...(activeDrive
          ? { recruitment_drive_id: activeDrive.recruitment_drive_id }
          : {}),
      },
      include: [
        {
          model: db.Scheme,
          as: "scheme",
          attributes: [
            "scheme_id",
            "scheme_code",
            "scheme_name",
            "scheme_name_mr",
          ],
          include: [
            {
              model: db.SchemeType,
              as: "schemeType",
              attributes: ["scheme_type_id", "scheme_code", "scheme_name"],
              required: true,
            },
          ],
          required: true,
        },
        {
          model: db.DistrictMaster,
          as: "district",
          attributes: ["district_id", "district_name", "district_name_mr"],
          required: false,
        },
        {
          model: db.EducationLevel,
          as: "minEducationLevel",
          attributes: ["level_id", "level_code", "level_name", "level_name_mr"],
          required: false,
        },
        {
          model: db.EducationLevel,
          as: "maxEducationLevel",
          attributes: ["level_id", "level_code", "level_name", "level_name_mr"],
          required: false,
        },
        {
          model: db.ExperienceDomain,
          as: "experienceDomain",
          attributes: ["id", "domain_code", "domain_name", "domain_name_mr"],
          required: false,
        },
        {
          model: db.PostDocumentRequirement,
          as: "documentRequirements",
          required: false,
          include: [
            {
              model: db.DocumentType,
              as: "documentType",
              attributes: [
                "doc_type_id",
                "doc_code",
                "doc_type_name",
                "doc_type_name_mr",
              ],
              required: false,
            },
          ],
        },
      ],
    });

    if (!post) {
      throw new ApiError(404, "Post not found");
    }

    const { scheme, district, ...rest } = post.toJSON();

    const formatted = {
      ...rest,
      is_open: Boolean(
        activeDrive &&
        activeDrive.status === "OPEN" &&
        activeDrive.applications_open &&
        (!activeDrive.application_start_at || new Date() >= new Date(activeDrive.application_start_at)) &&
        (!activeDrive.application_end_at || new Date() <= new Date(activeDrive.application_end_at)) &&
        rest.is_active &&
        !rest.is_closed
      ),
      female_only: rest.female_only,
      male_only: rest.male_only,
      available_positions: Math.max(
        0,
        (post.total_positions || 0) - (post.filled_positions || 0),
      ),
      scheme_code: scheme?.scheme_code || null,
      scheme_name: scheme?.scheme_name || null,
      scheme_name_en: scheme?.scheme_name || null,
      scheme_name_mr: scheme?.scheme_name_mr || null,
      scheme_type: scheme?.schemeType?.scheme_code || null,
      district_name: district?.district_name || null,
      district_name_en: district?.district_name || null,
      district_name_mr: district?.district_name_mr || null,
      min_education: post.minEducationLevel
        ? {
            level_id: post.minEducationLevel.level_id,
            level_name: post.minEducationLevel.level_name,
            level_name_en: post.minEducationLevel.level_name,
            level_name_mr: post.minEducationLevel.level_name_mr,
          }
        : null,
      max_education: post.maxEducationLevel
        ? {
            level_id: post.maxEducationLevel.level_id,
            level_name: post.maxEducationLevel.level_name,
            level_name_en: post.maxEducationLevel.level_name,
            level_name_mr: post.maxEducationLevel.level_name_mr,
          }
        : null,
    };

    res.status(200).json(formatted);
  } catch (error) {
    next(error);
  }
});

// ==================== CATEGORIES ====================

/**
 * @route GET /api/v1/public/categories
 * @desc Get all categories for dropdown (applicant personal info)
 * @access Public
 */
router.get("/categories", async (req, res, next) => {
  try {
    // const categories = await db.CategoryMaster.findAll({
    //   where: { is_active: true, is_deleted: false },
    //   attributes: ['category_id', 'category_code', 'category_name', 'category_name_mr', 'display_order'],
    //   order: [['display_order', 'ASC']]
    // });
    res.status(200).json([]);
  } catch (error) {
    next(error);
  }
});

/**
 * @route GET /api/v1/public/posts/:postId/categories
 * @desc Get allowed categories for a specific post
 * @access Public
 */
router.get("/posts/:postId/categories", async (req, res, next) => {
  try {
    // const postCategories = await db.PostCategory.findAll({
    //   where: { post_id: req.params.postId, is_active: true },
    //   include: [{
    //     model: db.CategoryMaster,
    //     as: 'category',
    //     where: { is_active: true, is_deleted: false },
    //     attributes: ['category_id', 'category_code', 'category_name', 'category_name_mr']
    //   }],
    //   order: [[{ model: db.CategoryMaster, as: 'category' }, 'display_order', 'ASC']]
    // });
    // const categories = postCategories.map(pc => pc.category);
    res.status(200).json([]);
  } catch (error) {
    next(error);
  }
});

// ==================== REJECTION REASONS ====================

/**
 * @route GET /api/v1/public/rejection-reasons
 * @desc Get all rejection reasons (for reference)
 * @access Public
 */
router.get("/rejection-reasons", async (req, res, next) => {
  try {
    const { category } = req.query;

    const where = { is_active: true };
    if (category) {
      where.category = category;
    }

    const reasons = await db.RejectionReason.findAll({
      where,
      attributes: [
        "id",
        "reason_code",
        "reason_text",
        "reason_text_mr",
        "category",
        "display_order",
      ],
      order: [
        ["category", "ASC"],
        ["display_order", "ASC"],
      ],
    });
    res.status(200).json(reasons);
  } catch (error) {
    next(error);
  }
});

// ==================== SKILLS ====================

router.get("/skills", async (req, res, next) => {
  try {
    const { lang } = req.query;
    const language = (lang || "en").toLowerCase();

    const skills = await db.SkillMaster.findAll({
      where: { is_active: true },
      attributes: [
        "skill_id",
        "skill_name",
        "skill_name_mr",
        "description",
        "description_mr",
      ],
      order: [["skill_id", "ASC"]],
    });

    const result = skills.map((s) => {
      const row = s.toJSON();
      const localizedName =
        language === "mr" && row.skill_name_mr
          ? row.skill_name_mr
          : row.skill_name;
      const localizedDescription =
        language === "mr" && row.description_mr
          ? row.description_mr
          : row.description;

      return {
        ...row,
        skill_name_localized: localizedName,
        description_localized: localizedDescription,
      };
    });

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

// ==================== BANNERS ====================

/**
 * @route GET /api/v1/public/banners
 * @desc Get all active banners
 * @access Public
 */
router.get("/banners", async (req, res, next) => {
  try {
    const banners = await db.BannerMaster.scope("onlyActive").findAll({
      attributes: [
        "banner_id",
        "banner_image_path",
        "banner_image_path_mr",
        "display_order",
      ],
      order: [
        ["display_order", "ASC"],
        ["banner_id", "DESC"],
      ],
    });
    res.status(200).json(banners);
  } catch (error) {
    next(error);
  }
});

// ==================== STATISTICS ====================

/**
 * @route GET /api/v1/public/stats
 * @desc Get public statistics (districts, posts, applicants, selected candidates)
 * @access Public
 */
router.get("/stats", async (req, res, next) => {
  try {
    const { lang } = req.query;
    const language = (lang || "en").toLowerCase();

    // Count districts
    const districtCount = await db.DistrictMaster.count({
      where: { is_active: true, is_deleted: false },
    });

    const recruitmentDriveService = require("../services/recruitmentDriveService");
    const drive = await recruitmentDriveService.getActiveDrive();
    const now = new Date();
    const applicationsAvailable = Boolean(
      drive &&
      drive.status === "OPEN" &&
      drive.applications_open &&
      (!drive.application_start_at || now >= new Date(drive.application_start_at)) &&
      (!drive.application_end_at || now <= new Date(drive.application_end_at))
    );
    const postCount = applicationsAvailable
      ? await db.PostMaster.count({
          where: {
            recruitment_drive_id: drive.recruitment_drive_id,
            is_active: true,
            is_closed: false,
            is_deleted: false,
          },
        })
      : 0;

    // Count total applicants (unique applicants who have registered)
    const applicantCount = await db.ApplicantMaster.count({
      where: { is_deleted: false },
    });

    // Count active, non-deleted schemes
    const schemeCount = await db.Scheme.count({
      where: { is_active: true, is_deleted: false },
    });

    const stats = {
      total_districts: districtCount,
      total_posts: postCount,
      total_applicants: applicantCount,
      total_schemes: schemeCount,
      labels: {
        en: {
          districts: "Districts",
          posts: "Available Posts",
          applicants: "Registered Applicants",
          schemes: "Schemes",
        },
        mr: {
          districts: "जिल्हे",
          posts: "उपलब्ध पदे",
          applicants: "नोंदणीकृत अर्जदार",
          schemes: "योजना",
        },
      },
    };

    res.status(200).json(stats);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
