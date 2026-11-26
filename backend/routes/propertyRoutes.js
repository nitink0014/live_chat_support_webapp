
import express from 'express';

import {
    getMyProperties,
    createProperty,
    updateProperty,
    updatePropertyStatus,
} from '../controllers/propertyController.js';

import protect from '../middleware/authMiddleware.js';
import propertyAccess from '../middleware/propertyAccessMiddleware.js';
import propertyManagement from '../middleware/propertyManagementMiddleware.js';

const router = express.Router();

// GET: All properties accessible to logged-in user
router.get(
    '/my',
    protect,
    getMyProperties
);

// POST: Create a property inside an organization
router.post(
    '/organizations/:organizationId',
    protect,
    createProperty
);

// PATCH: Update property details (active properties only)
router.patch(
    '/:propertyId',
    protect,
    propertyAccess,
    updateProperty
);

// PATCH: Activate / Deactivate property
// Allows access to inactive properties for reactivation.
router.patch(
    '/:propertyId/status',
    protect,
    propertyManagement,
    updatePropertyStatus
);

export default router;
