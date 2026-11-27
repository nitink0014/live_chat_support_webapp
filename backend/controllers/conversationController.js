
import mongoose from 'mongoose';

import Conversation from '../models/Conversation.js';
import Visitor from '../models/Visitor.js';
import Widget from '../models/Widget.js';
import Property from '../models/Property.js';
import Organization from '../models/Organization.js';
import PropertyMember from '../models/PropertyMember.js';

// ==========================================
// HELPER: BROADCAST ASSIGNMENT UPDATE
// ==========================================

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
// HELPER: VALIDATE WEBSITE DOMAIN
// ==========================================

const isAllowedOrigin = (origin, allowedDomains = []) => {
    if (!origin) return false;

    try {
        const hostname = new URL(origin).hostname.toLowerCase();

        return allowedDomains.some((domain) => {
            const allowedHostname = domain
                .trim()
                .toLowerCase()
                .replace(/^https?:\/\//, '')
                .replace(/\/.*$/, '')
                .replace(/:\d+$/, '');

            return hostname === allowedHostname;
        });
    } catch {
        return false;
    }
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

    if (!isAllowedOrigin(req.get('origin'), property.allowedDomains)) {
        return {
            error: 'This website domain is not allowed to use the widget.',
            status: 403,
        };
    }

    return { widget, property };
};

// ==========================================
// 1. VISITOR: CREATE OR GET CONVERSATION
// ==========================================

export const createOrGetConversation = async (req, res) => {
    try {
        const { visitorId } = req.body;

        if (!visitorId || typeof visitorId !== 'string') {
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
                message: 'Visitor not found. Track the visitor before starting a conversation.',
            });
        }

        // Find existing open conversation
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

        // Create new conversation
        const conversation = await Conversation.create({
            organization: widget.organization,
            property: property._id,
            widget: widget._id,
            visitor: visitor._id,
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
        // Recover if another request creates the conversation simultaneously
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
                            message: 'Open conversation retrieved successfully.',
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
// 2. AGENT: GET PROPERTY CONVERSATIONS
// ==========================================

export const getPropertyConversations = async (req, res) => {
    try {
        if (!req.membership.permissions.manageConversations) {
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

        // Filter by conversation status.
        if (req.query.status) {
            if (!['open', 'closed'].includes(req.query.status)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid conversation status.',
                });
            }

            filter.status = req.query.status;
        }

        // Agents can see:
        // 1. Conversations assigned to themselves.
        // 2. Conversations that are not assigned to anyone.
        //
        // Admins can see all conversations in the property.
        if (req.membership.role === 'agent') {
            filter.$or = [
                { assignedAgent: req.user._id },
                { assignedAgent: null },
            ];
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

        return res.status(200).json({
            success: true,
            count: conversations.length,
            total,
            page,
            totalPages: Math.ceil(total / limit),
            conversations,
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
// 3. AGENT: ASSIGN CONVERSATION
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

        const isAdmin = req.membership.role === 'admin';
        const isAgent = req.membership.role === 'agent';

        if (!req.membership.permissions.manageConversations) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to assign conversations.',
            });
        }

        let targetAgentId;

        // Agent can only assign a conversation to themselves.
        if (isAgent) {
            if (agentId && agentId.toString() !== req.user._id.toString()) {
                return res.status(403).json({
                    success: false,
                    message: 'Agents can only assign conversations to themselves.',
                });
            }

            targetAgentId = req.user._id;
        }

        // Admin can assign or reassign to another active agent.
        else if (isAdmin) {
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

        // Verify target belongs to this property.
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

        // Verify the target user account is active.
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

        // Atomic assignment:
        // Agents can claim only unassigned conversations.
        // Admins can assign or reassign conversations.
        const filter = {
            _id: conversationId,
            organization: req.organizationId,
            property: req.propertyId,
            status: 'open',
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
                    ? 'This conversation is already assigned or unavailable.'
                    : 'Open conversation not found.',
            });
        }

        // Broadcast to all agents and admins in this property.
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
// 4. AGENT: UNASSIGN CONVERSATION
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

        const isAdmin = req.membership.role === 'admin';
        const isAgent = req.membership.role === 'agent';

        if (!req.membership.permissions.manageConversations) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to unassign conversations.',
            });
        }

        const filter = {
            _id: conversationId,
            organization: req.organizationId,
            property: req.propertyId,
            status: 'open',
            assignedAgent: { $ne: null },
        };

        // Agents can only unassign their own conversations.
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
            return res.status(404).json({
                success: false,
                message: 'Conversation not found or you cannot unassign it.',
            });
        }

        // Broadcast to all agents and admins in this property.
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
