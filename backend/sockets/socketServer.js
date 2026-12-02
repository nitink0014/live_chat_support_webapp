
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';

import User from '../models/User.js';
import Property from '../models/Property.js';
import Organization from '../models/Organization.js';
import PropertyMember from '../models/PropertyMember.js';
import Widget from '../models/Widget.js';
import Visitor from '../models/Visitor.js';
import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';

import { sendPushNotification } from '../services/pushNotificationService.js';
import { isAllowedWidgetOrigin } from '../utils/widgetOrigin.js';

// ==========================================
// SOCKET SERVER INSTANCE
// ==========================================

let ioInstance = null;

// ==========================================
// TRUSTED DASHBOARD ORIGINS
// ==========================================

const getTrustedOrigins = () => {
    const configuredOrigins = [
        process.env.CLIENT_URL,
        ...(process.env.ALLOWED_ORIGINS || '').split(','),
    ];

    const developmentOrigins = [
        'http://localhost:5173',
        'http://localhost:5174',
        'http://127.0.0.1:5173',
        'http://127.0.0.1:5174',
        'http://localhost:5500',
        'http://127.0.0.1:5500',
    ];

    return [
        ...new Set(
            [...configuredOrigins, ...developmentOrigins]
                .map((origin) => origin?.trim())
                .filter(Boolean)
                .map((origin) => origin.replace(/\/$/, ''))
        ),
    ];
};

const isTrustedAgentOrigin = (origin) => {
    if (!origin) return false;

    return getTrustedOrigins().includes(
        origin.replace(/\/$/, '')
    );
};

// ==========================================
// COOKIE HELPER
// ==========================================

const getCookie = (cookieHeader, cookieName) => {
    if (!cookieHeader) return null;

    const cookies = cookieHeader.split(';');

    for (const cookie of cookies) {
        const [name, ...valueParts] = cookie.trim().split('=');

        if (name === cookieName) {
            return decodeURIComponent(valueParts.join('='));
        }
    }

    return null;
};

// ==========================================
// ROOM HELPERS
// ==========================================

const getPropertyRoom = (organizationId, propertyId) =>
    `property:${organizationId}:${propertyId}:agents`;

const getAdminRoom = (organizationId, propertyId) =>
    `property:${organizationId}:${propertyId}:admins`;

const getAgentRoom = (agentId) =>
    `agent:${agentId}`;

const getConversationRoom = (conversationId) =>
    `conversation:${conversationId}`;

const getVisitorRoom = (
    organizationId,
    propertyId,
    visitorMongoId
) =>
    `visitor:${organizationId}:${propertyId}:${visitorMongoId}`;

// ==========================================
// ASSIGNMENT ACCESS HELPER
// ==========================================

const canAgentAccessConversation = (socket, conversation) => {
    if (socket.data.role !== 'agent') {
        return false;
    }

    if (!socket.data.permissions?.manageConversations) {
        return false;
    }

    // Admin can access all conversations in their property.
    if (socket.data.membershipRole === 'admin') {
        return true;
    }

    // Regular agent can access only their assigned conversation.
    return (
        conversation.assignedAgent?.toString() ===
        socket.data.userId
    );
};

// ==========================================
// CHECK WHETHER SOCKET PROPERTY IS ACTIVE
// ==========================================

const isSocketPropertyActive = async (socket) => {
    const property = await Property.findOne({
        _id: socket.data.propertyId,
        organization: socket.data.organizationId,
        status: 'active',
        isDeleted: { $ne: true },
    }).select('_id');

    if (!property) {
        return false;
    }

    const organization = await Organization.findOne({
        _id: socket.data.organizationId,
        status: 'active',
    }).select('_id');

    if (!organization) {
        return false;
    }

    if (socket.data.role === 'visitor') {
        const widget = await Widget.findOne({
            _id: socket.data.widgetId,
            property: socket.data.propertyId,
            organization: socket.data.organizationId,
            isEnabled: true,
        }).select('_id');

        if (!widget) {
            return false;
        }
    }

    return true;
};

// ==========================================
// REVOKE PREVIOUS AGENT CONVERSATION ACCESS
// ==========================================

export const revokeAgentConversationAccess = async (
    conversationId,
    previousAgentId
) => {
    if (!ioInstance || !conversationId || !previousAgentId) {
        return;
    }

    try {
        const agentRoom = getAgentRoom(
            previousAgentId.toString()
        );

        const conversationRoom = getConversationRoom(
            conversationId.toString()
        );

        // Remove all sockets belonging to the previous agent
        // from this conversation room.
        await ioInstance
            .in(agentRoom)
            .socketsLeave(conversationRoom);

        console.log(
            `Conversation access revoked: ${conversationId} | Agent: ${previousAgentId}`
        );
    } catch (error) {
        console.error(
            'Conversation access revocation error:',
            error.message
        );
    }
};

// ==========================================
// DISCONNECT ALL SOCKETS OF AN AGENT
// ==========================================

export const disconnectAgentSockets = (userId) => {
    if (!ioInstance || !userId) {
        console.warn(
            'Socket server is not initialized or user ID is missing.'
        );

        return;
    }

    const agentRoom = getAgentRoom(userId.toString());

    ioInstance.in(agentRoom).disconnectSockets(true);

    console.log(
        `All Socket.IO connections disconnected for agent: ${userId}`
    );
};

// ==========================================
// DISCONNECT ALL SOCKETS OF A PROPERTY
// ==========================================

export const disconnectPropertySockets = async (
    organizationId,
    propertyId
) => {
    if (!ioInstance || !organizationId || !propertyId) {
        console.warn(
            'Socket server is not initialized or property details are missing.'
        );

        return;
    }

    try {
        const sockets = await ioInstance.fetchSockets();

        const matchingSockets = sockets.filter((socket) => {
            return (
                socket.data.organizationId?.toString() ===
                    organizationId.toString() &&
                socket.data.propertyId?.toString() ===
                    propertyId.toString()
            );
        });

        for (const socket of matchingSockets) {
            socket.disconnect(true);
        }

        console.log(
            `Disconnected ${matchingSockets.length} sockets for property: ${propertyId}`
        );
    } catch (error) {
        console.error(
            'Property socket disconnection error:',
            error.message
        );
    }
};

// ==========================================
// AUTHENTICATE AGENT
// ==========================================

const authenticateAgent = async (socket) => {
    const origin = socket.handshake.headers.origin;

    if (!isTrustedAgentOrigin(origin)) {
        throw new Error(
            'Agent connection from an untrusted website is not allowed.'
        );
    }

    const cookieHeader = socket.handshake.headers.cookie;

    const token = getCookie(
        cookieHeader,
        'chat_support_token'
    );

    if (!token) {
        throw new Error('Authentication required.');
    }

    if (!process.env.JWT_SECRET) {
        throw new Error('JWT_SECRET is missing.');
    }

    const decoded = jwt.verify(
        token,
        process.env.JWT_SECRET
    );

    const user = await User.findById(decoded.id);

    if (!user || user.status !== 'active') {
        throw new Error('Your user account is not active.');
    }

    const { propertyId } = socket.handshake.auth || {};

    if (!propertyId || !/^[a-f\d]{24}$/i.test(propertyId)) {
        throw new Error('A valid property ID is required.');
    }

    const property = await Property.findOne({
        _id: propertyId,
        status: 'active',
        isDeleted: { $ne: true },
    });

    if (!property) {
        throw new Error(
            'Property not found, inactive, or deleted.'
        );
    }

    const organization = await Organization.findOne({
        _id: property.organization,
        status: 'active',
    });

    if (!organization) {
        throw new Error('Organization not found or inactive.');
    }

    const membership = await PropertyMember.findOne({
        user: user._id,
        organization: organization._id,
        property: property._id,
        status: 'active',
    });

    if (!membership) {
        throw new Error('You do not have access to this property.');
    }

    socket.data.role = 'agent';
    socket.data.userId = user._id.toString();
    socket.data.propertyId = property._id.toString();
    socket.data.organizationId = organization._id.toString();
    socket.data.membershipId = membership._id.toString();
    socket.data.membershipRole = membership.role;
    socket.data.permissions = membership.permissions;

    return true;
};

// ==========================================
// AUTHENTICATE VISITOR
// ==========================================

const authenticateVisitor = async (socket) => {
    const {
        publicKey,
        visitorId,
        currentPage,
    } = socket.handshake.auth || {};

    if (!publicKey || !visitorId || !currentPage) {
        throw new Error(
            'Visitor publicKey, visitorId and currentPage are required.'
        );
    }

    const widget = await Widget.findOne({
        publicKey,
        isEnabled: true,
    });

    if (!widget) {
        throw new Error('Invalid or disabled widget.');
    }

    const property = await Property.findOne({
        _id: widget.property,
        organization: widget.organization,
        status: 'active',
        isDeleted: { $ne: true },
    });

    if (!property) {
        throw new Error(
            'Property not found, inactive, or deleted.'
        );
    }

    const organization = await Organization.findOne({
        _id: widget.organization,
        status: 'active',
    });

    if (!organization) {
        throw new Error('Organization not found or inactive.');
    }

    const origin = socket.handshake.headers.origin;

    const isAllowed = isAllowedWidgetOrigin(
        origin,
        property.allowedDomains
    );

    if (!isAllowed) {
        throw new Error('This website domain is not allowed.');
    }

    const visitor = await Visitor.findOne({
        organization: organization._id,
        property: property._id,
        widget: widget._id,
        visitorId,
    });

    if (!visitor) {
        throw new Error(
            'Visitor not found. Please track the visitor first.'
        );
    }

    socket.data.role = 'visitor';
    socket.data.visitorId = visitorId;
    socket.data.visitorMongoId = visitor._id.toString();
    socket.data.widgetId = widget._id.toString();
    socket.data.propertyId = property._id.toString();
    socket.data.organizationId = organization._id.toString();
    socket.data.currentPage = currentPage;

    return true;
};

// ==========================================
// VALIDATE CONVERSATION OWNERSHIP
// ==========================================

const validateVisitorConversation = (socket, conversation) => {
    return (
        socket.data.role === 'visitor' &&
        conversation.visitor.toString() ===
            socket.data.visitorMongoId &&
        conversation.widget.toString() ===
            socket.data.widgetId
    );
};

// ==========================================
// JOIN CONVERSATION
// ==========================================

const joinConversation = async (socket, conversationId) => {
    if (!conversationId || !/^[a-f\d]{24}$/i.test(conversationId)) {
        throw new Error('A valid conversation ID is required.');
    }

    const propertyActive = await isSocketPropertyActive(socket);

    if (!propertyActive) {
        throw new Error(
            'This website or widget is inactive or deleted.'
        );
    }

    const conversation = await Conversation.findOne({
        _id: conversationId,
        organization: socket.data.organizationId,
        property: socket.data.propertyId,
        status: 'open',
    });

    if (!conversation) {
        throw new Error('Open conversation not found.');
    }

    if (socket.data.role === 'visitor') {
        if (!validateVisitorConversation(socket, conversation)) {
            throw new Error('You cannot access this conversation.');
        }
    } else if (socket.data.role === 'agent') {
        if (!canAgentAccessConversation(socket, conversation)) {
            throw new Error(
                'This conversation is not assigned to you. Accept it first if it is unassigned.'
            );
        }
    } else {
        throw new Error('Unauthorized conversation access.');
    }

    await socket.join(
        getConversationRoom(conversationId)
    );

    return conversation;
};

// ==========================================
// PUSH NOTIFICATION HELPER
// ==========================================


const notifyAgentsAboutVisitorMessage = async ({ conversation }) => {
    try {
        let recipients = [];

        // CASE 1: Assigned conversation
        // Notify only the assigned agent.
        if (conversation.assignedAgent) {
            const membership = await PropertyMember.findOne({
                user: conversation.assignedAgent,
                organization: conversation.organization,
                property: conversation.property,
                role: 'agent',
                status: 'active',
                'permissions.manageConversations': true,
            }).populate({
                path: 'user',
                match: { status: 'active' },
                select: '_id',
            });

            if (membership?.user?._id) {
                recipients.push(membership.user._id);
            }
        }

        // CASE 2: Unassigned conversation
        // Notify all active agents and admins of this property.
        else {
            const memberships = await PropertyMember.find({
                organization: conversation.organization,
                property: conversation.property,
                role: { $in: ['admin', 'agent'] },
                status: 'active',
            }).populate({
                path: 'user',
                match: { status: 'active' },
                select: '_id',
            });

            recipients = memberships
                .filter((membership) => membership.user?._id)
                .map((membership) => membership.user._id);
        }

        if (recipients.length === 0) {
            console.log('No eligible members found for push notification.');
            return;
        }

        // Send notifications to all selected recipients.
        const results = await Promise.allSettled(
            recipients.map((userId) =>
                sendPushNotification({
                    userId,
                    propertyId: conversation.property,
                    title: conversation.assignedAgent
                        ? 'New visitor message'
                        : 'New visitor waiting',
                    message: conversation.assignedAgent
                        ? 'You have received a new visitor message.'
                        : 'A new visitor is waiting for an agent.',
                    url: '/agent/dashboard',
                })
            )
        );

        console.log('Visitor push notification results:', {
            conversationId: conversation._id.toString(),
            assigned: Boolean(conversation.assignedAgent),
            recipients: recipients.length,
            successful: results.filter(
                (result) => result.status === 'fulfilled'
            ).length,
            failed: results.filter(
                (result) => result.status === 'rejected'
            ).length,
        });

    } catch (error) {
        console.error(
            'Visitor push notification error:',
            error.message
        );
    }
};

// ==========================================
// SEND AND SAVE MESSAGE
// ==========================================

const handleSendMessage = async (
    io,
    socket,
    data,
    callback
) => {
    try {
        if (typeof callback !== 'function') return;

        const {
            conversationId,
            content,
        } = data || {};

        if (
            !conversationId ||
            !/^[a-f\d]{24}$/i.test(conversationId)
        ) {
            throw new Error(
                'A valid conversation ID is required.'
            );
        }

        if (
            typeof content !== 'string' ||
            !content.trim()
        ) {
            throw new Error('Message content is required.');
        }

        const cleanContent = content.trim();

        if (cleanContent.length > 5000) {
            throw new Error(
                'Message cannot exceed 5000 characters.'
            );
        }

        const propertyActive = await isSocketPropertyActive(socket);

        if (!propertyActive) {
            throw new Error(
                'This website or widget is inactive or deleted.'
            );
        }

        const conversationFilter = {
            _id: conversationId,
            organization: socket.data.organizationId,
            property: socket.data.propertyId,
            status: 'open',
        };

        if (socket.data.role === 'visitor') {
            conversationFilter.visitor =
                socket.data.visitorMongoId;

            conversationFilter.widget =
                socket.data.widgetId;
        } else if (socket.data.role === 'agent') {
            if (!socket.data.permissions?.manageConversations) {
                throw new Error(
                    'You do not have permission to send messages.'
                );
            }
        } else {
            throw new Error('Unauthorized message sender.');
        }

        const conversation = await Conversation.findOne(
            conversationFilter
        );

        if (!conversation) {
            throw new Error(
                'Open conversation not found or access denied.'
            );
        }

        // Re-check assignment on EVERY agent message.
        if (
            socket.data.role === 'agent' &&
            !canAgentAccessConversation(socket, conversation)
        ) {
            throw new Error(
                'You cannot reply to this conversation. It is not assigned to you.'
            );
        }

        const senderType = socket.data.role;

        const sender =
            senderType === 'agent'
                ? socket.data.userId
                : null;

        const message = await Message.create({
            organization: socket.data.organizationId,
            property: socket.data.propertyId,
            conversation: conversation._id,
            senderType,
            sender,
            content: cleanContent,
            messageType: 'text',
            status: 'sent',
        });

        conversation.lastMessage = cleanContent;
        conversation.lastMessageSenderType = senderType;
        conversation.lastMessageAt = message.createdAt;

        await conversation.save();

        const messageData = message.toObject();

        const propertyRoom = getPropertyRoom(
            socket.data.organizationId,
            socket.data.propertyId
        );

        const adminRoom = getAdminRoom(
            socket.data.organizationId,
            socket.data.propertyId
        );

        const visitorRoom = getVisitorRoom(
            socket.data.organizationId,
            socket.data.propertyId,
            conversation.visitor.toString()
        );

        const assignedAgentId = conversation.assignedAgent
            ? conversation.assignedAgent.toString()
            : null;

        const assignedAgentRoom = assignedAgentId
            ? getAgentRoom(assignedAgentId)
            : null;

        const updateData = {
            conversationId: conversation._id.toString(),
            lastMessage: cleanContent,
            lastMessageSenderType: senderType,
            lastMessageAt: conversation.lastMessageAt,
        };

        // ==================================
        // PRIVATE MESSAGE DELIVERY
        // ==================================

        // Visitor always receives their own conversation messages.
        io.to(visitorRoom).emit('message:new', messageData);

        // Only the currently assigned agent receives the message.
        if (assignedAgentRoom) {
            io.to(assignedAgentRoom).emit(
                'message:new',
                messageData
            );
        }

        // Admins retain access to every conversation.
        io.to(adminRoom).emit(
            'message:new',
            messageData
        );

        // ==================================
        // CONVERSATION LIST UPDATES
        // ==================================

        // Agents may receive list metadata for unassigned chats
        // so they can see and accept them.
        // This event does not contain the message object.
        const safeUpdateData = {
            conversationId: conversation._id.toString(),
            lastMessage: cleanContent,
            lastMessageSenderType: senderType,
            lastMessageAt: conversation.lastMessageAt,
            assignedAgent: assignedAgentId,
        };

        io.to(propertyRoom).emit(
            'conversation:updated',
            safeUpdateData
        );

        // ==================================
        // VISITOR MESSAGE NOTIFICATIONS
        // ==================================

        if (senderType === 'visitor') {
            const visitor = await Visitor.findOne({
                _id: conversation.visitor,
                organization: conversation.organization,
                property: conversation.property,
            }).select('name email');

            const notificationData = {
                conversationId: conversation._id.toString(),
                visitorName: visitor?.name || null,
                visitorEmail: visitor?.email || null,
                isAssigned: Boolean(assignedAgentId),
                assignedAgentId,
            };

            if (assignedAgentId) {
                // ==================================
                // ASSIGNED CONVERSATION
                // ==================================

                // Notify the assigned agent with message content.
                io.to(getAgentRoom(assignedAgentId)).emit(
                    'notification:visitor-message',
                    {
                        ...notificationData,
                        message: messageData,
                    }
                );

                // Also notify admins of this property.
                // Admins are allowed to access all conversations.
                io.to(adminRoom).emit(
                    'notification:visitor-message',
                    {
                        ...notificationData,
                        message: messageData,
                    }
                );

                console.log(
                    'Assigned visitor notification emitted:',
                    {
                        conversationId: conversation._id.toString(),
                        assignedAgentId,
                        adminRoom,
                    }
                );
            } else {
                // ==================================
                // UNASSIGNED CONVERSATION
                // ==================================

                // Notify all agents and admins in this property.
                // Only metadata is sent; message content is not exposed.
                io.to(propertyRoom).emit(
                    'notification:visitor-message',
                    notificationData
                );

                console.log(
                    'Unassigned visitor notification emitted:',
                    {
                        conversationId: conversation._id.toString(),
                        propertyRoom,
                    }
                );
            }

            // Browser push notification delivery.
            void notifyAgentsAboutVisitorMessage({
                conversation,
            });
        }

        callback({
            success: true,
            message: 'Message sent successfully.',
            data: messageData,
        });
    } catch (error) {
        console.error(
            'Message send error:',
            error.message
        );

        if (typeof callback === 'function') {
            callback({
                success: false,
                message:
                    error.message ||
                    'Unable to send message.',
            });
        }
    }
};

// ==========================================
// TYPING INDICATOR HANDLER
// ==========================================

const handleTyping = async (
    socket,
    data,
    isTyping
) => {
    try {
        const { conversationId } = data || {};

        if (
            !conversationId ||
            !/^[a-f\d]{24}$/i.test(conversationId)
        ) {
            return;
        }

        const propertyActive = await isSocketPropertyActive(socket);

        if (!propertyActive) return;

        const conversation = await Conversation.findOne({
            _id: conversationId,
            organization: socket.data.organizationId,
            property: socket.data.propertyId,
            status: 'open',
        });

        if (!conversation) return;

        const visitorRoom = getVisitorRoom(
            socket.data.organizationId,
            socket.data.propertyId,
            conversation.visitor.toString()
        );

        let targetRoom;

        // VISITOR TYPING
        if (socket.data.role === 'visitor') {
            if (!validateVisitorConversation(socket, conversation)) {
                return;
            }

            if (conversation.assignedAgent) {
                const assignedAgentRoom = getAgentRoom(
                    conversation.assignedAgent.toString()
                );

                const adminRoom = getAdminRoom(
                    socket.data.organizationId,
                    socket.data.propertyId
                );

                // Notify assigned agent and admins.
                socket
                    .to(assignedAgentRoom)
                    .to(adminRoom)
                    .emit('typing:update', {
                        conversationId,
                        role: socket.data.role,
                        isTyping,
                    });

                return;
            }

            // Unassigned conversation: notify property agents.
            targetRoom = getPropertyRoom(
                socket.data.organizationId,
                socket.data.propertyId
            );

        // AGENT TYPING
        } else if (socket.data.role === 'agent') {
            if (!canAgentAccessConversation(socket, conversation)) {
                return;
            }

            targetRoom = visitorRoom;

        } else {
            return;
        }

        socket.to(targetRoom).emit(
            'typing:update',
            {
                conversationId,
                role: socket.data.role,
                isTyping,
            }
        );

    } catch (error) {
        console.error(
            'Typing event error:',
            error.message
        );
    }
};

// ==========================================
// VISITOR ONLINE STATUS
// ==========================================

const setVisitorOnline = async (io, socket) => {
    if (socket.data.role !== 'visitor') return;

    const propertyActive = await isSocketPropertyActive(socket);

    if (!propertyActive) {
        throw new Error(
            'Website property or widget is inactive or deleted.'
        );
    }

    const visitorRoom = getVisitorRoom(
        socket.data.organizationId,
        socket.data.propertyId,
        socket.data.visitorMongoId
    );

    await socket.join(visitorRoom);

    const lastSeen = new Date();

    const visitor = await Visitor.findOneAndUpdate(
        {
            _id: socket.data.visitorMongoId,
            organization: socket.data.organizationId,
            property: socket.data.propertyId,
        },
        {
            $set: {
                isOnline: true,
                lastSeen,
                currentPage: socket.data.currentPage,
            },
        },
        { new: true }
    );

    if (!visitor) return;

    const propertyRoom = getPropertyRoom(
        socket.data.organizationId,
        socket.data.propertyId
    );

    io.to(propertyRoom).emit(
        'visitor:status',
        {
            visitorMongoId: socket.data.visitorMongoId,
            visitorId: socket.data.visitorId,
            isOnline: true,
            lastSeen,
            currentPage: socket.data.currentPage,
        }
    );
};

// ==========================================
// VISITOR OFFLINE STATUS
// ==========================================

const handleVisitorDisconnect = (io, socket) => {
    if (socket.data.role !== 'visitor') return;

    const visitorRoom = getVisitorRoom(
        socket.data.organizationId,
        socket.data.propertyId,
        socket.data.visitorMongoId
    );

    setTimeout(async () => {
        try {
            const activeSockets = await io
                .in(visitorRoom)
                .fetchSockets();

            if (activeSockets.length > 0) return;

            const lastSeen = new Date();

            const visitor = await Visitor.findOneAndUpdate(
                {
                    _id: socket.data.visitorMongoId,
                    organization: socket.data.organizationId,
                    property: socket.data.propertyId,
                },
                {
                    $set: {
                        isOnline: false,
                        lastSeen,
                    },
                },
                { new: true }
            );

            if (!visitor) return;

            const propertyRoom = getPropertyRoom(
                socket.data.organizationId,
                socket.data.propertyId
            );

            io.to(propertyRoom).emit(
                'visitor:status',
                {
                    visitorMongoId: socket.data.visitorMongoId,
                    visitorId: socket.data.visitorId,
                    isOnline: false,
                    lastSeen,
                }
            );
        } catch (error) {
            console.error(
                'Visitor offline status error:',
                error.message
            );
        }
    }, 2000);
};

// ==========================================
// INITIALIZE SOCKET SERVER
// ==========================================

const initializeSocketServer = (httpServer) => {
    const io = new Server(httpServer, {
        cors: {
            origin: true,
            credentials: true,
        },
    });

    ioInstance = io;

    // ======================================
    // SOCKET AUTHENTICATION
    // ======================================

    io.use(async (socket, next) => {
        try {
            const { role } = socket.handshake.auth || {};

            if (role === 'agent') {
                await authenticateAgent(socket);
            } else if (role === 'visitor') {
                await authenticateVisitor(socket);
            } else {
                throw new Error(
                    'Invalid socket connection role.'
                );
            }

            next();
        } catch (error) {
            console.error(
                'Socket authentication failed:',
                error.message
            );

            next(
                new Error(
                    error.message ||
                    'Socket authentication failed.'
                )
            );
        }
    });

    // ======================================
    // SOCKET CONNECTION
    // ======================================

    io.on('connection', async (socket) => {
        console.log(
            `Socket connected: ${socket.id} | Role: ${socket.data.role}`
        );

        try {
            // AGENT CONNECTION

            if (socket.data.role === 'agent') {
                const propertyRoom = getPropertyRoom(
                    socket.data.organizationId,
                    socket.data.propertyId
                );

                await socket.join(propertyRoom);

                await socket.join(
                    getAgentRoom(socket.data.userId)
                );

                // Admins have a separate private message room.
                if (socket.data.membershipRole === 'admin') {
                    await socket.join(
                        getAdminRoom(
                            socket.data.organizationId,
                            socket.data.propertyId
                        )
                    );
                }

                console.log('Agent joined rooms:', {
                    userId: socket.data.userId,
                    propertyRoom,
                    membershipRole: socket.data.membershipRole,
                    adminRoom:
                        socket.data.membershipRole === 'admin'
                            ? getAdminRoom(
                                socket.data.organizationId,
                                socket.data.propertyId
                            )
                            : null,
                });
            }

            // VISITOR CONNECTION

            if (socket.data.role === 'visitor') {
                await setVisitorOnline(io, socket);

                const conversation = await Conversation.findOne({
                    organization: socket.data.organizationId,
                    property: socket.data.propertyId,
                    widget: socket.data.widgetId,
                    visitor: socket.data.visitorMongoId,
                    status: 'open',
                });

                if (conversation) {
                    await socket.join(
                        getConversationRoom(
                            conversation._id.toString()
                        )
                    );

                    socket.emit(
                        'conversation:joined',
                        {
                            conversationId:
                                conversation._id.toString(),
                        }
                    );
                }
            }
        } catch (error) {
            console.error(
                'Socket connection setup error:',
                error.message
            );

            socket.disconnect(true);
            return;
        }

        // ==================================
        // CONVERSATION JOIN EVENT
        // ==================================

        socket.on(
            'conversation:join',
            async (data, callback) => {
                try {
                    const conversation = await joinConversation(
                        socket,
                        data?.conversationId
                    );

                    if (typeof callback === 'function') {
                        callback({
                            success: true,
                            message: 'Conversation joined successfully.',
                            conversationId:
                                conversation._id.toString(),
                        });
                    }
                } catch (error) {
                    if (typeof callback === 'function') {
                        callback({
                            success: false,
                            message: error.message,
                        });
                    }
                }
            }
        );

        // ==================================
        // MESSAGE EVENT
        // ==================================

        socket.on(
            'message:send',
            (data, callback) => {
                handleSendMessage(
                    io,
                    socket,
                    data,
                    callback
                );
            }
        );

        // ==================================
        // TYPING EVENTS
        // ==================================

        socket.on('typing:start', (data) => {
            handleTyping(socket, data, true);
        });

        socket.on('typing:stop', (data) => {
            handleTyping(socket, data, false);
        });

        // ==================================
        // DISCONNECT
        // ==================================

        socket.on('disconnect', (reason) => {
            console.log(
                `Socket disconnected: ${socket.id} | Reason: ${reason}`
            );

            handleVisitorDisconnect(io, socket);
        });
    });

    return io;
};

export default initializeSocketServer;
