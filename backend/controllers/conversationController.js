
import mongoose from 'mongoose';

import Conversation from '../models/Conversation.js';
import Visitor from '../models/Visitor.js';
import Widget from '../models/Widget.js';
import Property from '../models/Property.js';
import Organization from '../models/Organization.js';
import PropertyMember from '../models/PropertyMember.js';

import { isAllowedWidgetOrigin } from '../utils/widgetOrigin.js';
import { revokeAgentConversationAccess } from '../sockets/socketServer.js';// ==========================================
// HELPER: BROADCAST ASSIGNMENT UPDATE
// ==========================================
import Message from '../models/Message.js';
import ConversationRead from '../models/ConversationRead.js';
const broadcastAssignmentUpdate = (req, conversation, action) => {
    const io = req.app.get('io');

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

// ==========================================
// HELPER: GET ACTIVE WIDGET CONTEXT
// ==========================================

const getActiveWidgetContext = async (req) => {
    const { publicKey } = req.body;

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
// HELPER: CHECK CONVERSATION PERMISSION
// ==========================================

const hasConversationPermission = (req) => {
    return req.membership?.permissions?.manageConversations === true;
};

// ==========================================
// 1. VISITOR: CREATE OR GET CONVERSATION
// ==========================================

export const createOrGetConversation = async (req, res) => {
    try {
        const { visitorId } = req.body;

        if (
            !visitorId ||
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
                const { visitorId } = req.body;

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
                    visitorId: visitorId?.trim(),
                });

                if (visitor) {
                    const conversation = await Conversation.findOne({
                        organization: widget.organization,
                        property: property._id,
                        widget: widget._id,
                        visitor: visitor._id,
                        status: 'open',
                    });

                    if (conversation) {
                        return res.status(200).json({
                            success: true,
                            message:
                                'Open conversation retrieved successfully.',
                            conversation,
                        });
                    }
                }
            } catch (duplicateError) {
                console.error(
                    'Duplicate conversation recovery error:',
                    duplicateError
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

// ==========================================
// 2. AGENT / ADMIN: GET PROPERTY CONVERSATIONS
// ==========================================

export const getPropertyConversations = async (req, res) => {
    try {
        if (!hasConversationPermission(req)) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to view conversations.',
            });
        }

        const page = Math.max(1, parseInt(req.query.page, 10) || 1);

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

        const unreadCounts = await Message.aggregate([
            {
                $match: {
                    conversation: { $in: conversationIds },
                    senderType: 'visitor',
                    isDeleted: false,
                },
            },
            {
                $group: {
                    _id: '$conversation',
                    messages: {
                        $push: {
                            createdAt: '$createdAt',
                        },
                    },
                },
            },
        ]);

        const unreadMap = new Map();

        for (const item of unreadCounts) {
            const lastReadAt = readStateMap.get(item._id.toString());

            const count = item.messages.filter((message) => {
                if (!lastReadAt) return true;

                return new Date(message.createdAt) >
                    new Date(lastReadAt);
            }).length;

            unreadMap.set(item._id.toString(), count);
        }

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
// 3. AGENT / ADMIN: ASSIGN CONVERSATION
// ==========================================

export const assignConversation = async (req, res) => {
    try {
        const { conversationId } = req.params;
        const { agentId } = req.body;

        if (!mongoose.isValidObjectId(conversationId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid conversation ID.',
            });
        }

        const isAdmin = req.membership?.role === 'admin';
        const isAgent = req.membership?.role === 'agent';

        if (!hasConversationPermission(req)) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to assign conversations.',
            });
        }

        let targetAgentId;

        // Agents can only claim conversations for themselves.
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
            // Admins can assign or reassign to another active agent.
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

        // Confirm target agent is an active member of this property.
        const targetMembership = await PropertyMember.findOne({
            user: targetAgentId,
            organization: req.organizationId,
            property: req.propertyId,
            role: 'agent',
            status: 'active',
        });

        if (!targetMembership) {
            return res.status(404).json({
                success: false,
                message: 'Active agent not found in this property.',
            });
        }

        const User = mongoose.model('User');

        const targetUser = await User.findOne({
            _id: targetAgentId,
            status: 'active',
        });

        if (!targetUser) {
            return res.status(404).json({
                success: false,
                message: 'Agent account is not active.',
            });
        }

        // Read current assignment before updating.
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

        // Atomic assignment prevents two agents from claiming the same chat.
        const filter = {
            _id: conversationId,
            organization: req.organizationId,
            property: req.propertyId,
            status: 'open',
            assignedAgent: currentConversation.assignedAgent || null,
        };

        // Agents can only claim an unassigned conversation.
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

        // Remove the previous agent's active sockets from the conversation room.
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
// 4. AGENT / ADMIN: UNASSIGN CONVERSATION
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

        const isAdmin = req.membership?.role === 'admin';
        const isAgent = req.membership?.role === 'agent';

        if (!hasConversationPermission(req)) {
            return res.status(403).json({
                success: false,
                message:
                    'You do not have permission to unassign conversations.',
            });
        }

        const currentConversation = await Conversation.findOne({
            _id: conversationId,
            organization: req.organizationId,
            property: req.propertyId,
            status: 'open',
        }).select('assignedAgent');

        if (!currentConversation || !currentConversation.assignedAgent) {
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

        // Agents can unassign only their own conversations.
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

        // Immediately remove the previous agent's active sockets.
        await revokeAgentConversationRoom(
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
