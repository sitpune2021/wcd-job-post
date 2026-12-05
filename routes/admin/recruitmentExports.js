const express = require('express');
const fs = require('node:fs/promises');
const { authenticate, requirePermission, auditLog } = require('../../middleware/auth');
const { ApiError } = require('../../middleware/errorHandler');
const exportsService = require('../../services/admin/recruitmentExportService');

const router = express.Router();
const modules = { applicants: 'applicants', applications: 'applications', review: 'applications' };

router.post('/download/:id', async (req, res, next) => {
  try {
    const { file, name } = await exportsService.claimDownload(req.params.id, req.body?.ticket);
    res.set('Cache-Control', 'private, no-store');
    res.download(file, name, error => {
      if (error) return next(error);
      fs.rm(file, { force: true }).catch(() => {});
    });
  } catch (error) {
    next(error);
  }
});

router.use('/:kind', authenticate, (req, res, next) => {
  const { kind } = req.params;
  if (!Object.hasOwn(modules, kind)) return next(new ApiError(404, 'Export type not found'));
  if (!req.user?.admin_id) return next(new ApiError(403, 'Admin access required'));
  const moduleName = modules[kind];
  requirePermission(`${moduleName}.view`)(req, res, error => {
    if (error) return next(error);
    requirePermission(`${moduleName}.export`)(req, res, next);
  });
});

router.post('/:kind', auditLog('START_RECRUITMENT_EXCEL_EXPORT'), async (req, res, next) => {
  try {
    const data = await exportsService.start(req.params.kind, req.body || {}, req.user);
    return res.status(202).set('Cache-Control', 'no-store').json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

router.get('/:kind/:id', async (req, res, next) => {
  try {
    const data = await exportsService.status(req.params.kind, req.params.id, req.user);
    return res.set('Cache-Control', 'no-store').json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

router.post('/:kind/:id/ticket', async (req, res, next) => {
  try {
    const data = await exportsService.createTicket(req.params.kind, req.params.id, req.user);
    return res.set('Cache-Control', 'no-store').json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
