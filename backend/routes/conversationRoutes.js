
import express from 'express';

import {
    createOrGetConversation,
    startVisitorConversation,
    getPropertyConversations,
    assignConversation,
    unassignConversation,
    markConversationAsRead,
} from '../controllers/conversationController.js';

import {
    sendVisitorMessage,
    getConversationMessages,
    sendAgentMessage,
    getVisitorConversationMessages,
} from '../controllers/messageController.js';

import protect from '../middleware/authMiddleware.js';
import propertyAccess from '../middleware/propertyAccessMiddleware.js';

const router = express.Router();

// Visitor routes

// Combined visitor tracking + identification + conversation startup
router.post('/start', startVisitorConversation);

// Existing visitor routes (kept for backward compatibility)
router.post('/', createOrGetConversation);

router.post('/messages', sendVisitorMessage);

router.get(
    '/visitor/:conversationId/messages',
    getVisitorConversationMessages
);

// Agent routes

router.get(
    '/',
    protect,
    propertyAccess,
    getPropertyConversations
);

router.patch(
    '/:conversationId/read',
    protect,
    propertyAccess,
    markConversationAsRead
);

router.patch(
    '/:conversationId/assign',
    protect,
    propertyAccess,
    assignConversation
);

router.patch(
    '/:conversationId/unassign',
    protect,
    propertyAccess,
    unassignConversation
);

router.post(
    '/:conversationId/messages',
    protect,
    propertyAccess,
    sendAgentMessage
);

router.get(
    '/:conversationId/messages',
    protect,
    propertyAccess,
    getConversationMessages
);

export default router;
