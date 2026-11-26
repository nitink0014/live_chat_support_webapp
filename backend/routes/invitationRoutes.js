
import express from 'express';

import {
    createInvitation,
    acceptInvitation,
} from '../controllers/invitationController.js';

import protect from '../middleware/authMiddleware.js';
import propertyAccess from '../middleware/propertyAccessMiddleware.js';

const router = express.Router();

// ==================================
// CREATE INVITATION
// ==================================
// Admin must be logged in and have access to the property.
router.post(
    '/',
    protect,
    propertyAccess,
    createInvitation
);

// ==================================
// ACCEPT INVITATION
// ==================================
// Public endpoint: invited user does not need to log in first.
router.post(
    '/accept',
    acceptInvitation
);

export default router;
