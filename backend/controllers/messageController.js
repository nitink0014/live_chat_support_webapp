
import mongoose from 'mongoose';

import Message from '../models/Message.js';
import Conversation from '../models/Conversation.js';
import Widget from '../models/Widget.js';
import Visitor from '../models/Visitor.js';
import Property from '../models/Property.js';
import Organization from '../models/Organization.js';

import { isAllowedWidgetOrigin } from '../utils/widgetOrigin.js';

// ==========================================
// HELPER: VALIDATE PUBLIC WIDGET ACCESS
// ==========================================

const getActiveWidgetContext = async (req) => {
    const publicKey = req.body?.publicKey || req.query?.publicKey;

    if (!publicKey || typeof publicKey !== 'string') {
        return {
            error: 'Widget public key is required.',
            status: 400,
        };
    }

    const widget = await Widget.findOne({
        publicKey: publicKey.trim(),
        isEnabled: true,
    });

    if (!widget) {
        return {
            error: 'Widget not found or disabled.',
            status: 404,
        };
    }

    const property = await Property.findOne({
        _id: widget.property,
        organization: widget.organization,
        status: 'active',
        isDeleted: { $ne: true },
    });

    if (!property) {
        return {
            error: 'Website property is unavailable.',
            status: 404,
        };
    }

    const organization = await Organization.findOne({
        _id: widget.organization,
        status: 'active',
    });

    if (!organization) {
        return {
            error: 'Organization is unavailable.',
            status: 404,
        };
    }

    const isAllowed = isAllowedWidgetOrigin(
        req.get('origin'),
        property.allowedDomains
    );

    if (!isAllowed) {
        return {
            error: 'This website domain is not allowed to use the widget.',
            status: 403,
        };
    }

    return {
        widget,
        property,
        organization,
    };
};

// ==========================================
// HELPER: CHECK AGENT CONVERSATION ACCESS
// ==========================================

const canAccessConversation = (req, conversation) => {
    // Only admins and agents are allowed through this helper.
    const role = req.membership?.role;

    // Admin can access all conversations in their property.
    if (role === 'admin') {
        return true;
    }

    // Other roles cannot access agent conversations.
    if (role !== 'agent') {
        return false;
    }

    // Agents can access only conversations currently assigned to them.
    if (!conversation.assignedAgent || !req.user?._id) {
        return false;
    }

    return (
        conversation.assignedAgent.toString() ===
        req.user._id.toString()
    );
};

// ==========================================
// HELPER: CHECK CONVERSATION PERMISSION
// ==========================================

const hasConversationPermission = (req) => {
    return req.membership?.permissions?.manageConversations === true;
};

// ==========================================
// 1. VISITOR SENDS A MESSAGE
// ==========================================

export const sendVisitorMessage = async (req, res) => {
    try {
        const {
            visitorId,
            conversationId,
            content,
        } = req.body;

        if (
            !visitorId ||
            typeof visitorId !== 'string' ||
            !conversationId ||
            !mongoose.isValidObjectId(conversationId)
        ) {
            return res.status(400).json({
                success: false,
                message:
                    'Valid visitor ID and conversation ID are required.',
            });
        }

        if (
            typeof content !== 'string' ||
            !content.trim() ||
            content.trim().length > 10000
        ) {
            return res.status(400).json({
                success: false,
                message:
                    'Message must be between 1 and 10000 characters.',
            });
        }

        const context = await getActiveWidgetContext(req);

        if (context.error) {
            return res.status(context.status).json({
                success: false,
                message: context.error,
            });
        }

        const { widget, property } = context;

        const visitor = await Visitor.findOne({
            organization: widget.organization,
            property: property._id,
            widget: widget._id,
            visitorId: visitorId.trim(),
        });

        if (!visitor) {
            return res.status(404).json({
                success: false,
                message: 'Visitor not found.',
            });
        }

        const conversation = await Conversation.findOne({
            _id: conversationId,
            organization: widget.organization,
            property: property._id,
            widget: widget._id,
            visitor: visitor._id,
            status: 'open',
        });

        if (!conversation) {
            return res.status(404).json({
                success: false,
                message: 'Open conversation not found.',
            });
        }

        const message = await Message.create({
            organization: widget.organization,
            property: property._id,
            conversation: conversation._id,
            senderType: 'visitor',
            sender: null,
            content: content.trim(),
            messageType: 'text',
            status: 'sent',
        });

        conversation.lastMessage = message.content;
        conversation.lastMessageSenderType = 'visitor';
        conversation.lastMessageAt = message.createdAt;

        await conversation.save();

        return res.status(201).json({
            success: true,
            message: 'Message sent successfully.',
            data: {
                _id: message._id,
                conversation: message.conversation,
                senderType: message.senderType,
                content: message.content,
                messageType: message.messageType,
                status: message.status,
                createdAt: message.createdAt,
            },
        });
    } catch (error) {
        console.error('Send visitor message error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to send message.',
        });
    }
};

// ==========================================
// 2. AGENT / ADMIN: GET CONVERSATION MESSAGES
// ==========================================

export const getConversationMessages = async (req, res) => {
    try {
        if (!hasConversationPermission(req)) {
            return res.status(403).json({
                success: false,
                message:
                    'You do not have permission to view conversations.',
            });
        }

        const { conversationId } = req.params;

        if (!mongoose.isValidObjectId(conversationId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid conversation ID.',
            });
        }

        const conversation = await Conversation.findOne({
            _id: conversationId,
            organization: req.organizationId,
            property: req.propertyId,
        });

        if (!conversation) {
            return res.status(404).json({
                success: false,
                message: 'Conversation not found.',
            });
        }

        /*
         * ADMIN:
         * Can view messages for every conversation in this property.
         *
         * AGENT:
         * Can view messages only if currently assigned.
         *
         * UNASSIGNED:
         * No agent can view messages until someone accepts it.
         */

        if (!canAccessConversation(req, conversation)) {
            return res.status(403).json({
                success: false,
                message:
                    'You cannot access these messages. Accept the conversation if it is unassigned, or wait until it is assigned to you.',
            });
        }

        const messages = await Message.find({
            organization: req.organizationId,
            property: req.propertyId,
            conversation: conversation._id,
            isDeleted: false,
        })
            .sort({ createdAt: 1 })
            .lean();

        return res.status(200).json({
            success: true,
            count: messages.length,
            messages,
        });
    } catch (error) {
        console.error('Get conversation messages error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to retrieve conversation messages.',
        });
    }
};

// ==========================================
// 3. VISITOR RETRIEVES THEIR OWN MESSAGES
// ==========================================

export const getVisitorConversationMessages = async (req, res) => {
    try {
        const { conversationId } = req.params;
        const { visitorId } = req.query;

        if (!mongoose.isValidObjectId(conversationId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid conversation ID.',
            });
        }

        if (!visitorId || typeof visitorId !== 'string') {
            return res.status(400).json({
                success: false,
                message: 'Valid visitor ID is required.',
            });
        }

        const context = await getActiveWidgetContext(req);

        if (context.error) {
            return res.status(context.status).json({
                success: false,
                message: context.error,
            });
        }

        const { widget, property } = context;

        const visitor = await Visitor.findOne({
            organization: widget.organization,
            property: property._id,
            widget: widget._id,
            visitorId: visitorId.trim(),
        });

        if (!visitor) {
            return res.status(404).json({
                success: false,
                message: 'Visitor not found.',
            });
        }

        const conversation = await Conversation.findOne({
            _id: conversationId,
            organization: widget.organization,
            property: property._id,
            widget: widget._id,
            visitor: visitor._id,
        });

        if (!conversation) {
            return res.status(404).json({
                success: false,
                message: 'Conversation not found.',
            });
        }

        const messages = await Message.find({
            organization: widget.organization,
            property: property._id,
            conversation: conversation._id,
            isDeleted: false,
        })
            .select(
                '_id conversation senderType sender content messageType status createdAt'
            )
            .sort({ createdAt: 1 })
            .lean();

        return res.status(200).json({
            success: true,
            count: messages.length,
            messages,
        });
    } catch (error) {
        console.error(
            'Get visitor conversation messages error:',
            error
        );

        return res.status(500).json({
            success: false,
            message: 'Unable to retrieve conversation messages.',
        });
    }
};

// ==========================================
// 4. AGENT / ADMIN: SEND A MESSAGE
// ==========================================

export const sendAgentMessage = async (req, res) => {
    try {
        if (!hasConversationPermission(req)) {
            return res.status(403).json({
                success: false,
                message:
                    'You do not have permission to send messages.',
            });
        }

        const { conversationId } = req.params;
        const { content } = req.body;

        if (!mongoose.isValidObjectId(conversationId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid conversation ID.',
            });
        }

        if (
            typeof content !== 'string' ||
            !content.trim() ||
            content.trim().length > 10000
        ) {
            return res.status(400).json({
                success: false,
                message:
                    'Message must be between 1 and 10000 characters.',
            });
        }

        const conversation = await Conversation.findOne({
            _id: conversationId,
            organization: req.organizationId,
            property: req.propertyId,
            status: 'open',
        });

        if (!conversation) {
            return res.status(404).json({
                success: false,
                message: 'Open conversation not found.',
            });
        }

        /*
         * Admin can reply to any conversation.
         * Agent can reply only to their currently assigned conversation.
         * An agent must accept an unassigned conversation first.
         */

        if (!canAccessConversation(req, conversation)) {
            return res.status(403).json({
                success: false,
                message:
                    'You cannot reply to this conversation. Accept it first if it is unassigned, or wait until it is assigned to you.',
            });
        }

        const message = await Message.create({
            organization: req.organizationId,
            property: req.propertyId,
            conversation: conversation._id,
            senderType: 'agent',
            sender: req.user._id,
            content: content.trim(),
            messageType: 'text',
            status: 'sent',
        });

        conversation.lastMessage = message.content;
        conversation.lastMessageSenderType = 'agent';
        conversation.lastMessageAt = message.createdAt;

        await conversation.save();

        return res.status(201).json({
            success: true,
            message: 'Agent reply sent successfully.',
            data: message,
        });
    } catch (error) {
        console.error('Send agent message error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to send agent reply.',
        });
    }
};
