
import mongoose from 'mongoose';

import Message from '../models/Message.js';
import Conversation from '../models/Conversation.js';
import Widget from '../models/Widget.js';
import Visitor from '../models/Visitor.js';
import Property from '../models/Property.js';
import Organization from '../models/Organization.js';

import { isAllowedWidgetOrigin } from '../utils/widgetOrigin.js';

import {
    getSocketServer,
    emitConversationMessage,
    notifyAgentsAboutVisitorMessage,
} from '../sockets/socketServer.js';

const MAX_MESSAGE_LENGTH = 5000;

// ==========================================
// HELPERS
// ==========================================

/*
 * Fetch active widget, property and organization
 * using a single MongoDB aggregation request.
 */
const getActiveWidgetContext = async (req) => {
    const publicKey =
        req.body?.publicKey ||
        req.query?.publicKey;

    if (
        typeof publicKey !== 'string' ||
        !publicKey.trim()
    ) {
        return {
            error: 'Widget public key is required.',
            status: 400,
        };
    }

    const [record] = await Widget.aggregate([
        {
            $match: {
                publicKey: publicKey.trim(),
                isEnabled: true,
            },
        },
        {
            $lookup: {
                from: Property.collection.name,
                let: {
                    propertyId: '$property',
                    organizationId: '$organization',
                },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $and: [
                                    {
                                        $eq: [
                                            '$_id',
                                            '$$propertyId',
                                        ],
                                    },
                                    {
                                        $eq: [
                                            '$organization',
                                            '$$organizationId',
                                        ],
                                    },
                                ],
                            },
                            status: 'active',
                            isDeleted: {
                                $ne: true,
                            },
                        },
                    },
                    {
                        $project: {
                            _id: 1,
                            organization: 1,
                            allowedDomains: 1,
                        },
                    },
                    {
                        $lookup: {
                            from: Organization.collection.name,
                            let: {
                                organizationId: '$organization',
                            },
                            pipeline: [
                                {
                                    $match: {
                                        $expr: {
                                            $and: [
                                                {
                                                    $eq: [
                                                        '$_id',
                                                        '$$organizationId',
                                                    ],
                                                },
                                                {
                                                    $eq: [
                                                        '$status',
                                                        'active',
                                                    ],
                                                },
                                            ],
                                        },
                                    },
                                },
                                {
                                    $project: {
                                        _id: 1,
                                        status: 1,
                                    },
                                },
                            ],
                            as: 'activeOrganization',
                        },
                    },
                    {
                        $unwind: '$activeOrganization',
                    },
                ],
                as: 'activeProperty',
            },
        },
        {
            $unwind: '$activeProperty',
        },
        {
            $project: {
                _id: 1,
                publicKey: 1,
                organization: 1,
                activeProperty: 1,
            },
        },
    ]);

    if (!record) {
        return {
            error: 'Widget not found or unavailable.',
            status: 404,
        };
    }

    const {
        activeOrganization,
        ...property
    } = record.activeProperty;

    if (
        !isAllowedWidgetOrigin(
            req.get('origin'),
            property.allowedDomains
        )
    ) {
        return {
            error: 'This website domain is not allowed to use the widget.',
            status: 403,
        };
    }

    const widget = {
        _id: record._id,
        property: property._id,
        organization: record.organization,
        publicKey: record.publicKey,
    };

    return {
        widget,
        property,
        organization: activeOrganization,
    };
};

const hasConversationPermission = (req) =>
    req.membership?.permissions?.manageConversations === true;

const canAccessConversation = (req, conversation) => {
    const role = req.membership?.role;

    if (role === 'admin') {
        return true;
    }

    if (role !== 'agent') {
        return false;
    }

    return (
        Boolean(conversation.assignedAgent) &&
        conversation.assignedAgent.toString() ===
            req.user?._id?.toString()
    );
};

const validateMessageContent = (content) => {
    if (typeof content !== 'string') {
        return {
            valid: false,
            message: 'Message content is required.',
        };
    }

    const cleanContent = content.trim();

    if (!cleanContent) {
        return {
            valid: false,
            message: 'Message content cannot be empty.',
        };
    }

    if (cleanContent.length > MAX_MESSAGE_LENGTH) {
        return {
            valid: false,
            message: `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`,
        };
    }

    return {
        valid: true,
        content: cleanContent,
    };
};

/*
 * Saves the message first, then updates the conversation preview.
 *
 * The conversation is checked again during the update to reduce
 * the chance of saving a message after a conversation is closed
 * or reassigned.
 *
 * This intentionally does not require MongoDB transactions.
 */
const saveMessageAndUpdateConversation = async ({
    conversation,
    senderType,
    sender,
    content,
    additionalConversationFilter = {},
}) => {
    const message = await Message.create({
        organization: conversation.organization,
        property: conversation.property,
        conversation: conversation._id,
        senderType,
        sender: sender || null,
        content,
        messageType: 'text',
        status: 'sent',
    });

    const updateFilter = {
        _id: conversation._id,
        organization: conversation.organization,
        property: conversation.property,
        status: 'open',
        ...additionalConversationFilter,
        lastMessageAt: {
            $lte: message.createdAt,
        },
    };

    const updateResult = await Conversation.updateOne(
        updateFilter,
        {
            $set: {
                lastMessage: content,
                lastMessageSenderType: senderType,
                lastMessageAt: message.createdAt,
            },
        }
    );

    if (updateResult.matchedCount === 0) {
        /*
         * A newer message may already have updated the preview.
         * Check whether the conversation itself is still valid.
         */
        const stillValid = await Conversation.exists({
            _id: conversation._id,
            organization: conversation.organization,
            property: conversation.property,
            status: 'open',
            ...additionalConversationFilter,
        });

        if (!stillValid) {
            await Message.deleteOne({
                _id: message._id,
            });

            throw new Error(
                'Conversation is no longer available or its assignment changed.'
            );
        }
    }

    return message;
};

const broadcastMessage = async ({
    req,
    conversation,
    message,
}) => {
    const io = req.app.get('io') || getSocketServer();

    if (!io) {
        console.error(
            'Socket.IO instance unavailable. Message was saved but could not be broadcast.'
        );

        return;
    }

    emitConversationMessage(
        io,
        conversation,
        message
    );
};

// ==========================================
// 1. VISITOR SENDS A MESSAGE
// ==========================================

export const sendVisitorMessage = async (req, res) => {
    try {
        const {
            visitorId,
            conversationId,
        } = req.body || {};

        const validation = validateMessageContent(
            req.body?.content
        );

        if (
            typeof visitorId !== 'string' ||
            !visitorId.trim() ||
            !mongoose.isValidObjectId(conversationId)
        ) {
            return res.status(400).json({
                success: false,
                message:
                    'Valid visitor ID and conversation ID are required.',
            });
        }

        if (!validation.valid) {
            return res.status(400).json({
                success: false,
                message: validation.message,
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

        /*
         * Validate visitor and conversation in one
         * MongoDB aggregation request.
         *
         * Conversation.visitor must match the visitor
         * belonging to this organization, property,
         * widget and visitorId.
         */
        const [conversation] = await Conversation.aggregate([
            {
                $match: {
                    _id: new mongoose.Types.ObjectId(
                        conversationId
                    ),
                    organization: widget.organization,
                    property: property._id,
                    widget: widget._id,
                    status: 'open',
                },
            },
            {
                $lookup: {
                    from: Visitor.collection.name,
                    let: {
                        conversationVisitorId: '$visitor',
                    },
                    pipeline: [
                        {
                            $match: {
                                $expr: {
                                    $and: [
                                        {
                                            $eq: [
                                                '$_id',
                                                '$$conversationVisitorId',
                                            ],
                                        },
                                        {
                                            $eq: [
                                                '$organization',
                                                widget.organization,
                                            ],
                                        },
                                        {
                                            $eq: [
                                                '$property',
                                                property._id,
                                            ],
                                        },
                                        {
                                            $eq: [
                                                '$widget',
                                                widget._id,
                                            ],
                                        },
                                        {
                                            $eq: [
                                                '$visitorId',
                                                visitorId.trim(),
                                            ],
                                        },
                                    ],
                                },
                            },
                        },
                        {
                            $project: {
                                _id: 1,
                            },
                        },
                    ],
                    as: 'validatedVisitor',
                },
            },
            {
                $match: {
                    'validatedVisitor.0': {
                        $exists: true,
                    },
                },
            },
            {
                $project: {
                    validatedVisitor: 0,
                },
            },
        ]);

        if (!conversation) {
            return res.status(404).json({
                success: false,
                message:
                    'Visitor or open conversation not found.',
            });
        }

        const message = await saveMessageAndUpdateConversation({
            conversation,
            senderType: 'visitor',
            sender: null,
            content: validation.content,
            additionalConversationFilter: {
                widget: widget._id,
                visitor: conversation.visitor,
            },
        });

        await broadcastMessage({
            req,
            conversation,
            message,
        });

        // Push notification is independent of the HTTP response.
        void notifyAgentsAboutVisitorMessage({
            conversation,
        });

        return res.status(201).json({
            success: true,
            message: 'Message sent successfully.',
            data: {
                _id: message._id,
                organization: message.organization,
                property: message.property,
                conversation: message.conversation,
                senderType: message.senderType,
                sender: message.sender,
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
            message:
                error.message ===
                'Conversation is no longer available or its assignment changed.'
                    ? error.message
                    : 'Unable to send message.',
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
            isDeleted: {
                $ne: true,
            },
        })
            .sort({
                createdAt: 1,
            })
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

        if (
            typeof visitorId !== 'string' ||
            !visitorId.trim()
        ) {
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
        })
            .select('_id')
            .lean();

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
        })
            .select('_id organization property widget visitor')
            .lean();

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
            isDeleted: {
                $ne: true,
            },
        })
            .select(
                '_id conversation senderType sender content messageType status createdAt'
            )
            .sort({
                createdAt: 1,
            })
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

        const validation = validateMessageContent(
            req.body?.content
        );

        if (!mongoose.isValidObjectId(conversationId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid conversation ID.',
            });
        }

        if (!validation.valid) {
            return res.status(400).json({
                success: false,
                message: validation.message,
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

        if (!canAccessConversation(req, conversation)) {
            return res.status(403).json({
                success: false,
                message:
                    'You cannot reply to this conversation. Accept it first if it is unassigned, or wait until it is assigned to you.',
            });
        }

        const additionalConversationFilter = {};

        if (req.membership.role === 'agent') {
            additionalConversationFilter.assignedAgent =
                req.user._id;
        }

        const message = await saveMessageAndUpdateConversation({
            conversation,
            senderType: 'agent',
            sender: req.user._id,
            content: validation.content,
            additionalConversationFilter,
        });

        await broadcastMessage({
            req,
            conversation,
            message,
        });

        return res.status(201).json({
            success: true,
            message: 'Agent reply sent successfully.',
            data: message,
        });
    } catch (error) {
        console.error('Send agent message error:', error);

        return res.status(500).json({
            success: false,
            message:
                error.message ===
                'Conversation is no longer available or its assignment changed.'
                    ? error.message
                    : 'Unable to send agent reply.',
        });
    }
};
