
import express from 'express';

import {
    createAgent,
    getPropertyAgents,
    updateMemberRole,
    updateMemberStatus,
    getAgentProperties,
    assignAgentProperties,
} from '../controllers/agentController.js';

import protect from '../middleware/authMiddleware.js';
import propertyAccess from '../middleware/propertyAccessMiddleware.js';

const router = express.Router();

// Create agent manually
router.post('/create', protect, propertyAccess, createAgent);

// Get members of selected property
router.get('/', protect, propertyAccess, getPropertyAgents);

// Get agent property assignments
router.get(
    '/:userId/properties',
    protect,
    propertyAccess,
    getAgentProperties
);

// Synchronize agent property assignments
router.post(
    '/:userId/properties',
    protect,
    propertyAccess,
    assignAgentProperties
);

// Update member role
router.patch(
    '/:membershipId/role',
    protect,
    propertyAccess,
    updateMemberRole
);

// Activate or deactivate member
router.patch(
    '/:membershipId/status',
    protect,
    propertyAccess,
    updateMemberStatus
);

export default router;
