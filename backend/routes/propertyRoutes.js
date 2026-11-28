
import express from 'express';

import {
    getMyProperties,
    createProperty,
    updateProperty,
    updatePropertyStatus,
    deleteProperty,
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

// PATCH: Update property details
router.patch(
    '/:propertyId',
    protect,
    propertyAccess,
    updateProperty
);

// PATCH: Activate / Deactivate property
router.patch(
    '/:propertyId/status',
    protect,
    propertyManagement,
    updatePropertyStatus
);

// DELETE: Soft-delete property
router.delete(
    '/:propertyId',
    protect,
    propertyManagement,
    deleteProperty
);

export default router;
