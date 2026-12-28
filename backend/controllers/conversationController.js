import mongoose from 'mongoose';

import Conversation from '../models/Conversation.js';
import Visitor from '../models/Visitor.js';
import Widget from '../models/Widget.js';
import Property from '../models/Property.js';
import Organization from '../models/Organization.js';
import PropertyMember from '../models/PropertyMember.js';
import Message from '../models/Message.js';
import ConversationRead from '../models/ConversationRead.js';

import { isAllowedWidgetOrigin } from '../utils/widgetOrigin.js';
import {
    revokeAgentConversationAccess,
    getSocketServer,
} from '../sockets/socketServer.js';

// ==========================================
// HELPERS
// ==========================================

const hasConversationPermission = (req) =>
    req.membership?.permissions?.manageConversations === true;

const broadcastAssignmentUpdate = (req, conversation, action) => {
    const io = req.app.get('io') || getSocketServer();

    if (!io) {
        console.error('Socket.IO instance not available.');
        return;
    }

    const propertyRoom =
        `property:${req.organizationId}:${req.propertyId}:agents`;

    io.to(propertyRoom).emit('conversation:assignment-updated', {
        action,
        conversationId: conversation._id.toString(),
        conversation,
    });
};

const getActiveWidgetContext = async (req) => {
    const publicKey = req.body?.publicKey;

    if (
        typeof publicKey !== 'string' ||
        !publicKey.trim()
    ) {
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
            error: 'Website property is inactive or deleted.',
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

    return { widget, property, organization };
};

// ==========================================
// 1. VISITOR: CREATE OR GET CONVERSATION
// ==========================================

export const createOrGetConversation = async (req, res) => {
    try {
        const { visitorId } = req.body || {};

        if (
            typeof visitorId !== 'string' ||
            !visitorId.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: 'Visitor ID is required.',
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
                message:
                    'Visitor not found. Track the visitor before starting a conversation.',
            });
        }

        const existingConversation = await Conversation.findOne({
            organization: widget.organization,
            property: property._id,
            widget: widget._id,
            visitor: visitor._id,
            status: 'open',
        }).sort({ lastMessageAt: -1 });

        if (existingConversation) {
            return res.status(200).json({
                success: true,
                message: 'Open conversation retrieved successfully.',
                conversation: existingConversation,
            });
        }

        const conversation = await Conversation.create({
            organization: widget.organization,
            property: property._id,
            widget: widget._id,
            visitor: visitor._id,
            assignedAgent: null,
            status: 'open',
            lastMessage: '',
            lastMessageSenderType: null,
            lastMessageAt: new Date(),
        });

        return res.status(201).json({
            success: true,
            message: 'Conversation created successfully.',
            conversation,
        });
    } catch (error) {
        if (error.code === 11000) {
            try {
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
                    visitorId: req.body.visitorId.trim(),
                });

                if (visitor) {
                    const conversation = await Conversation.findOne({
                        organization: widget.organization,
                        property: property._id,
                        widget: widget._id,
                        visitor: visitor._id,
                        status: 'open',
                    }).sort({ lastMessageAt: -1 });

                    if (conversation) {
                        return res.status(200).json({
                            success: true,
                            message:
                                'Open conversation retrieved successfully.',
                            conversation,
                        });
                    }
                }
            } catch (recoveryError) {
                console.error(
                    'Duplicate conversation recovery error:',
                    recoveryError
                );
            }
        }

        console.error('Create conversation error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to create conversation.',
        });
    }
};


export const startVisitorConversation = async (req, res) => {
    try {
        const {
            publicKey,
            visitorId,
            browserId,
            name,
            email,
            currentPage,
            referrer,
            browserName,
            browserVersion,
            operatingSystem,
            operatingSystemVersion,
            device,
        } = req.body || {};

        if (
            typeof visitorId !== 'string' ||
            !visitorId.trim() ||
            visitorId.trim().length > 150
        ) {
            return res.status(400).json({
                success: false,
                message: 'A valid visitor ID is required.',
            });
        }

        if (
            typeof browserId !== 'string' ||
            !browserId.trim() ||
            browserId.trim().length > 150
        ) {
            return res.status(400).json({
                success: false,
                message: 'A valid browser ID is required.',
            });
        }

        if (
            typeof name !== 'string' ||
            name.trim().length < 2 ||
            name.trim().length > 80
        ) {
            return res.status(400).json({
                success: false,
                message: 'Name must be between 2 and 80 characters.',
            });
        }

        if (
            typeof email !== 'string' ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
        ) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email address.',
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

        const validDevices = [
            'desktop',
            'mobile',
            'tablet',
            'unknown',
        ];

        // Create or update visitor and save identification together.
        const visitor = await Visitor.findOneAndUpdate(
            {
                organization: widget.organization,
                property: property._id,
                widget: widget._id,
                visitorId: visitorId.trim(),
            },
            {
                $set: {
                    organization: widget.organization,
                    property: property._id,
                    widget: widget._id,
                    visitorId: visitorId.trim(),
                    browserId: browserId.trim(),
                    name: name.trim(),
                    email: email.trim().toLowerCase(),
                    currentPage: currentPage || null,
                    referrer: referrer || null,
                    browserName: browserName || 'Unknown',
                    browserVersion: browserVersion || null,
                    operatingSystem: operatingSystem || 'Unknown',
                    operatingSystemVersion:
                        operatingSystemVersion || null,
                    device: validDevices.includes(device)
                        ? device
                        : 'unknown',
                    userAgent: req.get('user-agent') || null,
                    ipAddress: req.ip || null,
                    isOnline: true,
                    lastSeen: new Date(),
                },
            },
            {
                new: true,
                upsert: true,
                runValidators: true,
                setDefaultsOnInsert: true,
            }
        );

        let conversation = await Conversation.findOne({
            organization: widget.organization,
            property: property._id,
            widget: widget._id,
            visitor: visitor._id,
            status: 'open',
        }).sort({ lastMessageAt: -1 });

        let created = false;

        if (!conversation) {
            try {
                conversation = await Conversation.create({
                    organization: widget.organization,
                    property: property._id,
                    widget: widget._id,
                    visitor: visitor._id,
                    assignedAgent: null,
                    status: 'open',
                    lastMessage: '',
                    lastMessageSenderType: null,
                    lastMessageAt: new Date(),
                });

                created = true;
            } catch (error) {
                // Handle simultaneous requests for the same visitor.
                if (error.code !== 11000) {
                    throw error;
                }

                conversation = await Conversation.findOne({
                    organization: widget.organization,
                    property: property._id,
                    widget: widget._id,
                    visitor: visitor._id,
                    status: 'open',
                }).sort({ lastMessageAt: -1 });

                if (!conversation) {
                    throw error;
                }
            }
        }

        return res.status(created ? 201 : 200).json({
            success: true,
            message: created
                ? 'Visitor and conversation started successfully.'
                : 'Visitor and conversation retrieved successfully.',
            visitor: {
                _id: visitor._id,
                visitorId: visitor.visitorId,
                name: visitor.name,
                email: visitor.email,
            },
            conversation,
        });

    } catch (error) {
        console.error('Start visitor conversation error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to start visitor conversation.',
        });
    }
};




// ==========================================
// 2. GET PROPERTY CONVERSATIONS
// ==========================================

export const getPropertyConversations = async (req, res) => {
    try {
        if (!hasConversationPermission(req)) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to view conversations.',
            });
        }

        const page = Math.max(
            1,
            parseInt(req.query.page, 10) || 1
        );

        const limit = Math.min(
            100,
            Math.max(1, parseInt(req.query.limit, 10) || 20)
        );

        const skip = (page - 1) * limit;

        const filter = {
            organization: req.organizationId,
            property: req.propertyId,
        };

        if (req.query.status) {
            if (!['open', 'closed'].includes(req.query.status)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid conversation status.',
                });
            }

            filter.status = req.query.status;
        }

        if (req.membership.role === 'agent') {
            filter.$or = [
                { assignedAgent: req.user._id },
                { assignedAgent: null },
            ];
        } else if (req.membership.role !== 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized conversation access.',
            });
        }

        const [conversations, total] = await Promise.all([
            Conversation.find(filter)
                .populate(
                    'visitor',
                    'name email isOnline lastSeen currentPage browserName device'
                )
                .populate('assignedAgent', 'name email')
                .sort({ lastMessageAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),

            Conversation.countDocuments(filter),
        ]);

        if (conversations.length === 0) {
            return res.status(200).json({
                success: true,
                count: 0,
                total,
                page,
                totalPages: Math.ceil(total / limit),
                conversations: [],
            });
        }

        const conversationIds = conversations.map(
            (conversation) => conversation._id
        );

        const readStates = await ConversationRead.find({
            conversation: { $in: conversationIds },
            user: req.user._id,
        }).lean();

        const readStateMap = new Map(
            readStates.map((item) => [
                item.conversation.toString(),
                item.lastReadAt,
            ])
        );

        /*
         * Count unread visitor messages without loading every message
         * into memory. This also includes legacy messages where
         * isDeleted does not exist.
         */
        const unreadResults = await Promise.all(
            conversations.map(async (conversation) => {
                const conversationId = conversation._id;
                const lastReadAt = readStateMap.get(
                    conversationId.toString()
                );

                const messageFilter = {
                    organization: req.organizationId,
                    property: req.propertyId,
                    conversation: conversationId,
                    senderType: 'visitor',
                    isDeleted: { $ne: true },
                };

                if (lastReadAt) {
                    messageFilter.createdAt = {
                        $gt: lastReadAt,
                    };
                }

                const count = await Message.countDocuments(
                    messageFilter
                );

                return [
                    conversationId.toString(),
                    count,
                ];
            })
        );

        const unreadMap = new Map(unreadResults);

        const conversationsWithUnreadCount = conversations.map(
            (conversation) => ({
                ...conversation,
                unreadCount:
                    unreadMap.get(conversation._id.toString()) || 0,
            })
        );

        return res.status(200).json({
            success: true,
            count: conversationsWithUnreadCount.length,
            total,
            page,
            totalPages: Math.ceil(total / limit),
            conversations: conversationsWithUnreadCount,
        });
    } catch (error) {
        console.error('Get property conversations error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to retrieve conversations.',
        });
    }
};

// ==========================================
// 3. ASSIGN CONVERSATION
// ==========================================

export const assignConversation = async (req, res) => {
    try {
        const { conversationId } = req.params;
        const { agentId } = req.body || {};

        if (!mongoose.isValidObjectId(conversationId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid conversation ID.',
            });
        }

        if (!hasConversationPermission(req)) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to assign conversations.',
            });
        }

        const isAdmin = req.membership.role === 'admin';
        const isAgent = req.membership.role === 'agent';

        let targetAgentId;

        if (isAgent) {
            if (
                agentId &&
                agentId.toString() !== req.user._id.toString()
            ) {
                return res.status(403).json({
                    success: false,
                    message:
                        'Agents can only assign conversations to themselves.',
                });
            }

            targetAgentId = req.user._id;
        } else if (isAdmin) {
            if (!mongoose.isValidObjectId(agentId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Valid agent ID is required.',
                });
            }

            targetAgentId = agentId;
        } else {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized assignment action.',
            });
        }

        const targetMembership = await PropertyMember.findOne({
            user: targetAgentId,
            organization: req.organizationId,
            property: req.propertyId,
            role: 'agent',
            status: 'active',
            'permissions.manageConversations': true,
        });

        if (!targetMembership) {
            return res.status(404).json({
                success: false,
                message:
                    'Active agent with conversation permission not found in this property.',
            });
        }

        const User = mongoose.model('User');

        const targetUser = await User.findOne({
            _id: targetAgentId,
            status: 'active',
        }).select('_id');

        if (!targetUser) {
            return res.status(404).json({
                success: false,
                message: 'Agent account is not active.',
            });
        }

        const currentConversation = await Conversation.findOne({
            _id: conversationId,
            organization: req.organizationId,
            property: req.propertyId,
            status: 'open',
        }).select('assignedAgent');

        if (!currentConversation) {
            return res.status(404).json({
                success: false,
                message: 'Open conversation not found.',
            });
        }

        const previousAgentId = currentConversation.assignedAgent
            ? currentConversation.assignedAgent.toString()
            : null;

        const filter = {
            _id: conversationId,
            organization: req.organizationId,
            property: req.propertyId,
            status: 'open',
            assignedAgent: currentConversation.assignedAgent || null,
        };

        if (isAgent) {
            filter.assignedAgent = null;
        }

        const updatedConversation = await Conversation.findOneAndUpdate(
            filter,
            {
                $set: {
                    assignedAgent: targetAgentId,
                },
            },
            {
                new: true,
                runValidators: true,
            }
        )
            .populate('assignedAgent', 'name email')
            .populate('visitor', 'name email isOnline lastSeen');

        if (!updatedConversation) {
            return res.status(409).json({
                success: false,
                message: isAgent
                    ? 'This conversation has already been accepted or is unavailable.'
                    : 'Conversation assignment changed. Please refresh and try again.',
            });
        }

        const newAgentId = targetAgentId.toString();

        if (
            previousAgentId &&
            previousAgentId !== newAgentId
        ) {
            await revokeAgentConversationAccess(
                conversationId,
                previousAgentId
            );
        }

        broadcastAssignmentUpdate(
            req,
            updatedConversation,
            'assigned'
        );

        return res.status(200).json({
            success: true,
            message: 'Conversation assigned successfully.',
            conversation: updatedConversation,
        });
    } catch (error) {
        console.error('Assign conversation error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to assign conversation.',
        });
    }
};

// ==========================================
// 4. UNASSIGN CONVERSATION
// ==========================================

export const unassignConversation = async (req, res) => {
    try {
        const { conversationId } = req.params;

        if (!mongoose.isValidObjectId(conversationId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid conversation ID.',
            });
        }

        if (!hasConversationPermission(req)) {
            return res.status(403).json({
                success: false,
                message:
                    'You do not have permission to unassign conversations.',
            });
        }

        const isAdmin = req.membership.role === 'admin';
        const isAgent = req.membership.role === 'agent';

        const currentConversation = await Conversation.findOne({
            _id: conversationId,
            organization: req.organizationId,
            property: req.propertyId,
            status: 'open',
        }).select('assignedAgent');

        if (
            !currentConversation ||
            !currentConversation.assignedAgent
        ) {
            return res.status(404).json({
                success: false,
                message: 'Assigned conversation not found.',
            });
        }

        const previousAgentId =
            currentConversation.assignedAgent.toString();

        const filter = {
            _id: conversationId,
            organization: req.organizationId,
            property: req.propertyId,
            status: 'open',
            assignedAgent: currentConversation.assignedAgent,
        };

        if (isAgent) {
            filter.assignedAgent = req.user._id;
        } else if (!isAdmin) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized unassignment action.',
            });
        }

        const updatedConversation = await Conversation.findOneAndUpdate(
            filter,
            {
                $set: {
                    assignedAgent: null,
                },
            },
            {
                new: true,
                runValidators: true,
            }
        )
            .populate('assignedAgent', 'name email')
            .populate('visitor', 'name email isOnline lastSeen');

        if (!updatedConversation) {
            return res.status(409).json({
                success: false,
                message:
                    'Conversation assignment changed or you cannot unassign it.',
            });
        }

        await revokeAgentConversationAccess(
            conversationId,
            previousAgentId
        );

        broadcastAssignmentUpdate(
            req,
            updatedConversation,
            'unassigned'
        );

        return res.status(200).json({
            success: true,
            message: 'Conversation unassigned successfully.',
            conversation: updatedConversation,
        });
    } catch (error) {
        console.error('Unassign conversation error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to unassign conversation.',
        });
    }
};

// ==========================================
// 5. MARK CONVERSATION AS READ
// ==========================================

export const markConversationAsRead = async (req, res) => {
    try {
        const { conversationId } = req.params;

        if (!mongoose.isValidObjectId(conversationId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid conversation ID.',
            });
        }

        if (!hasConversationPermission(req)) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to read conversations.',
            });
        }

        const filter = {
            _id: conversationId,
            organization: req.organizationId,
            property: req.propertyId,
            status: 'open',
        };

        if (req.membership.role === 'agent') {
            filter.$or = [
                { assignedAgent: req.user._id },
                { assignedAgent: null },
            ];
        } else if (req.membership.role !== 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized conversation access.',
            });
        }

        const conversation = await Conversation.findOne(filter);

        if (!conversation) {
            return res.status(404).json({
                success: false,
                message: 'Conversation not found or access denied.',
            });
        }

        const lastReadAt = new Date();

        await ConversationRead.findOneAndUpdate(
            {
                conversation: conversation._id,
                user: req.user._id,
            },
            {
                $set: { lastReadAt },
            },
            {
                upsert: true,
                new: true,
                runValidators: true,
                setDefaultsOnInsert: true,
            }
        );

        return res.status(200).json({
            success: true,
            message: 'Conversation marked as read.',
            lastReadAt,
        });
    } catch (error) {
        console.error('Mark conversation as read error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to mark conversation as read.',
        });
    }
};