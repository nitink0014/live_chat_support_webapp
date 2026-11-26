
import express from 'express';

import {
    createOrGetConversation,
    getPropertyConversations,
    assignConversation,
    unassignConversation,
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

// ==========================================
// VISITOR ROUTES
// ==========================================

// Visitor: Create or retrieve conversation
router.post('/', createOrGetConversation);

// Visitor: Send message
router.post('/messages', sendVisitorMessage);

// ==========================================
// AGENT ROUTES
// ==========================================

// Agent: Get all conversations
router.get(
    '/',
    protect,
    propertyAccess,
    getPropertyConversations
);

// Agent: Assign conversation
router.patch(
    '/:conversationId/assign',
    protect,
    propertyAccess,
    assignConversation
);

// Agent: Send reply
router.post(
    '/:conversationId/messages',
    protect,
    propertyAccess,
    sendAgentMessage
);

// Agent: Unassign conversation
router.patch(
    '/:conversationId/unassign',
    protect,
    propertyAccess,
    unassignConversation
);

// Visitor: Retrieve conversation history
router.get(
    '/visitor/:conversationId/messages',
    getVisitorConversationMessages
);
// Agent: Get conversation messages
router.get(
    '/:conversationId/messages',
    protect,
    propertyAccess,
    getConversationMessages
);

export default router;
