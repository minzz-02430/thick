const express = require('express');
const { authenticateToken, scopeToBranch, requireRoles } = require('../../middlewares/authMiddleware');
const supportController = require('./supportController');

const router = express.Router();

router.post(
  '/requests',
  authenticateToken,
  requireRoles('parent', 'student'),
  supportController.createRequest,
);

router.get(
  '/requests/pending',
  authenticateToken,
  requireRoles('admin', 'manager'),
  scopeToBranch,
  supportController.getPendingRequests,
);

router.patch(
  '/requests/:id/status',
  authenticateToken,
  requireRoles('admin', 'manager'),
  scopeToBranch,
  supportController.updateRequestStatus,
);

module.exports = router;
