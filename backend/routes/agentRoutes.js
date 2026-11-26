
import express from 'express';

import {
    getPropertyAgents,
    getPendingInvitations,
    updateMemberRole,
    updateMemberStatus,
    revokeInvitation,
    getAgentProperties,
    assignAgentProperties,
} from '../controllers/agentController.js';

import protect from '../middleware/authMiddleware.js';
import propertyAccess from '../middleware/propertyAccessMiddleware.js';

const router = express.Router();

// Get members of the currently selected property
router.get('/', protect, propertyAccess, getPropertyAgents);

// Get pending invitations
router.get('/invitations', protect, propertyAccess, getPendingInvitations);

// Get an agent's existing property assignments
router.get(
    '/:userId/properties',
    protect,
    propertyAccess,
    getAgentProperties
);

// Synchronize an agent's property assignments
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

// Activate or deactivate a member
router.patch(
    '/:membershipId/status',
    protect,
    propertyAccess,
    updateMemberStatus
);

// Revoke pending invitation
router.patch(
    '/invitations/:invitationId/revoke',
    protect,
    propertyAccess,
    revokeInvitation
);

export default router;
