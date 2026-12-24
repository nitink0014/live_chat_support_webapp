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

let ioInstance = null;

const MAX_MESSAGE_LENGTH = 5000;

// ==========================================
// SOCKET SERVER ACCESS
// ==========================================

export const getSocketServer = () => ioInstance;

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
            try {
                return decodeURIComponent(valueParts.join('='));
            } catch {
                return null;
            }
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
// AGENT CONVERSATION ACCESS
// ==========================================

const canAgentAccessConversation = (socket, conversation) => {
    if (socket.data.role !== 'agent') {
        return false;
    }

    if (!socket.data.permissions?.manageConversations) {
        return false;
    }

    if (socket.data.membershipRole === 'admin') {
        return true;
    }

    return (
        conversation.assignedAgent?.toString() ===
        socket.data.userId
    );
};

// ==========================================
// PROPERTY / MEMBERSHIP VALIDATION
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

        return Boolean(widget);
    }

    if (socket.data.role === 'agent') {
        const membership = await PropertyMember.findOne({
            _id: socket.data.membershipId,
            user: socket.data.userId,
            organization: socket.data.organizationId,
            property: socket.data.propertyId,
            status: 'active',
            'permissions.manageConversations': true,
        }).select('_id');

        if (!membership) {
            return false;
        }

        const user = await User.findOne({
            _id: socket.data.userId,
            status: 'active',
        }).select('_id');

        return Boolean(user);
    }

    return false;
};

// ==========================================
// REVOKE PREVIOUS AGENT ACCESS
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

    ioInstance
        .in(getAgentRoom(userId.toString()))
        .disconnectSockets(true);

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

    const token = getCookie(
        socket.handshake.headers.cookie,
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

    if (!decoded?.id) {
        throw new Error('Invalid authentication token.');
    }

    const user = await User.findById(decoded.id);

    if (!user || user.status !== 'active') {
        throw new Error('Your user account is not active.');
    }

    const { propertyId } = socket.handshake.auth || {};

    if (
        typeof propertyId !== 'string' ||
        !/^[a-f\d]{24}$/i.test(propertyId)
    ) {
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
        'permissions.manageConversations': true,
    });

    if (!membership) {
        throw new Error(
            'You do not have permission to access conversations in this property.'
        );
    }

    socket.data.role = 'agent';
    socket.data.userId = user._id.toString();
    socket.data.propertyId = property._id.toString();
    socket.data.organizationId = organization._id.toString();
    socket.data.membershipId = membership._id.toString();
    socket.data.membershipRole = membership.role;
    socket.data.permissions = membership.permissions.toObject
        ? membership.permissions.toObject()
        : membership.permissions;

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

    if (
        typeof publicKey !== 'string' ||
        !publicKey.trim() ||
        typeof visitorId !== 'string' ||
        !visitorId.trim() ||
        typeof currentPage !== 'string' ||
        !currentPage.trim()
    ) {
        throw new Error(
            'Visitor publicKey, visitorId and currentPage are required.'
        );
    }

    let parsedPage;

    try {
        parsedPage = new URL(currentPage);
    } catch {
        throw new Error('A valid visitor page URL is required.');
    }

    if (!['http:', 'https:'].includes(parsedPage.protocol)) {
        throw new Error('Only HTTP and HTTPS visitor pages are allowed.');
    }

    const cleanPublicKey = publicKey.trim();
    const cleanVisitorId = visitorId.trim();

    const widget = await Widget.findOne({
        publicKey: cleanPublicKey,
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

    if (
        !isAllowedWidgetOrigin(
            origin,
            property.allowedDomains
        )
    ) {
        throw new Error('This website domain is not allowed.');
    }

    const visitor = await Visitor.findOne({
        organization: organization._id,
        property: property._id,
        widget: widget._id,
        visitorId: cleanVisitorId,
    });

    if (!visitor) {
        throw new Error(
            'Visitor not found. Please track the visitor first.'
        );
    }

    socket.data.role = 'visitor';
    socket.data.visitorId = cleanVisitorId;
    socket.data.visitorMongoId = visitor._id.toString();
    socket.data.widgetId = widget._id.toString();
    socket.data.propertyId = property._id.toString();
    socket.data.organizationId = organization._id.toString();
    socket.data.currentPage = parsedPage.href;

    return true;
};

// ==========================================
// VISITOR CONVERSATION OWNERSHIP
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
    if (
        typeof conversationId !== 'string' ||
        !/^[a-f\d]{24}$/i.test(conversationId)
    ) {
        throw new Error('A valid conversation ID is required.');
    }

    if (!(await isSocketPropertyActive(socket))) {
        throw new Error(
            'This website, property, or account is inactive.'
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
// BROADCAST MESSAGE TO AUTHORIZED RECIPIENTS
// ==========================================

export const emitConversationMessage = (
    io,
    conversation,
    message
) => {
    if (!io || !conversation || !message) {
        return;
    }

    const messageData = message.toObject
        ? message.toObject()
        : message;

    const organizationId =
        conversation.organization.toString();

    const propertyId =
        conversation.property.toString();

    const visitorId =
        conversation.visitor.toString();

    const propertyRoom = getPropertyRoom(
        organizationId,
        propertyId
    );

    const adminRoom = getAdminRoom(
        organizationId,
        propertyId
    );

    const visitorRoom = getVisitorRoom(
        organizationId,
        propertyId,
        visitorId
    );

    const assignedAgentId = conversation.assignedAgent
        ? conversation.assignedAgent._id
            ? conversation.assignedAgent._id.toString()
            : conversation.assignedAgent.toString()
        : null;

    const assignedAgentRoom = assignedAgentId
        ? getAgentRoom(assignedAgentId)
        : null;

    // Actual message content goes only to authorized recipients.
    io.to(visitorRoom).emit('message:new', messageData);

    if (assignedAgentRoom) {
        io.to(assignedAgentRoom).emit(
            'message:new',
            messageData
        );
    }

    // Admins can access all conversations in their property.
    io.to(adminRoom).emit('message:new', messageData);

    const conversationId = conversation._id.toString();

    const metadataUpdate = {
        conversationId,
        lastMessageSenderType:
            messageData.senderType,
        lastMessageAt: messageData.createdAt,
        assignedAgent: assignedAgentId,
    };

    /*
     * All property members can receive activity metadata.
     * Exclude the assigned agent and admins from this broadcast,
     * because they receive the richer update separately.
     */
    let propertyBroadcast = io.to(propertyRoom);

    if (assignedAgentRoom) {
        propertyBroadcast = propertyBroadcast.except(
            assignedAgentRoom
        );
    }

    propertyBroadcast = propertyBroadcast.except(adminRoom);

    propertyBroadcast.emit(
        'conversation:updated',
        metadataUpdate
    );

    const authorizedUpdate = {
        ...metadataUpdate,
        lastMessage: messageData.content,
    };

    if (assignedAgentRoom) {
        io.to(assignedAgentRoom).emit(
            'conversation:updated',
            authorizedUpdate
        );
    }

    io.to(adminRoom).emit(
        'conversation:updated',
        authorizedUpdate
    );
};

// ==========================================
// PUSH NOTIFICATION HELPER
// ==========================================

export const notifyAgentsAboutVisitorMessage = async ({
    conversation,
}) => {
    try {
        let memberships = [];

        if (conversation.assignedAgent) {
            memberships = await PropertyMember.find({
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
        } else {
            memberships = await PropertyMember.find({
                organization: conversation.organization,
                property: conversation.property,
                role: { $in: ['admin', 'agent'] },
                status: 'active',
                'permissions.manageConversations': true,
            }).populate({
                path: 'user',
                match: { status: 'active' },
                select: '_id',
            });
        }

        const recipients = [
            ...new Set(
                memberships
                    .filter((membership) => membership.user?._id)
                    .map((membership) => membership.user._id.toString())
            ),
        ];

        if (recipients.length === 0) {
            console.log(
                'No eligible members found for push notification.'
            );
            return;
        }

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
// SOCKET MESSAGE PERSISTENCE
// ==========================================

const persistSocketMessage = async ({
    conversation,
    senderType,
    sender,
    content,
    additionalFilter,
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
        ...additionalFilter,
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
        const stillValid = await Conversation.exists({
            _id: conversation._id,
            organization: conversation.organization,
            property: conversation.property,
            status: 'open',
            ...additionalFilter,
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

// ==========================================
// SEND MESSAGE HANDLER
// ==========================================

const handleSendMessage = async (
    io,
    socket,
    data,
    callback
) => {
    try {
        if (typeof callback !== 'function') {
            return;
        }

        const {
            conversationId,
            content,
        } = data || {};

        if (
            typeof conversationId !== 'string' ||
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

        if (cleanContent.length > MAX_MESSAGE_LENGTH) {
            throw new Error(
                `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`
            );
        }

        if (!(await isSocketPropertyActive(socket))) {
            socket.disconnect(true);

            throw new Error(
                'Your account or property access is no longer active.'
            );
        }

        const conversationFilter = {
            _id: conversationId,
            organization: socket.data.organizationId,
            property: socket.data.propertyId,
            status: 'open',
        };

        const additionalFilter = {};

        if (socket.data.role === 'visitor') {
            conversationFilter.visitor =
                socket.data.visitorMongoId;

            conversationFilter.widget =
                socket.data.widgetId;

            additionalFilter.visitor =
                socket.data.visitorMongoId;

            additionalFilter.widget =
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

        if (socket.data.role === 'agent') {
            if (!canAgentAccessConversation(socket, conversation)) {
                throw new Error(
                    'You cannot reply to this conversation. It is not assigned to you.'
                );
            }

            if (socket.data.membershipRole === 'agent') {
                additionalFilter.assignedAgent =
                    socket.data.userId;
            }
        }

        const senderType = socket.data.role;

        const sender =
            senderType === 'agent'
                ? socket.data.userId
                : null;

        const message = await persistSocketMessage({
            conversation,
            senderType,
            sender,
            content: cleanContent,
            additionalFilter,
        });

        const latestConversation = await Conversation.findById(
            conversation._id
        ).lean();

        if (!latestConversation) {
            throw new Error('Conversation no longer exists.');
        }

        emitConversationMessage(
            io,
            latestConversation,
            message
        );

        if (senderType === 'visitor') {
            void notifyAgentsAboutVisitorMessage({
                conversation: latestConversation,
            });

            const visitor = await Visitor.findOne({
                _id: latestConversation.visitor,
                organization: latestConversation.organization,
                property: latestConversation.property,
            }).select('name email');

            const notificationData = {
                conversationId: latestConversation._id.toString(),
                visitorName: visitor?.name || null,
                visitorEmail: visitor?.email || null,
                isAssigned: Boolean(
                    latestConversation.assignedAgent
                ),
                assignedAgentId:
                    latestConversation.assignedAgent?.toString() || null,
            };

            const propertyRoom = getPropertyRoom(
                latestConversation.organization,
                latestConversation.property
            );

            const adminRoom = getAdminRoom(
                latestConversation.organization,
                latestConversation.property
            );

            if (latestConversation.assignedAgent) {
                const assignedAgentId =
                    latestConversation.assignedAgent.toString();

                io.to(getAgentRoom(assignedAgentId)).emit(
                    'notification:visitor-message',
                    {
                        ...notificationData,
                        message: message.toObject(),
                    }
                );

                io.to(adminRoom).emit(
                    'notification:visitor-message',
                    {
                        ...notificationData,
                        message: message.toObject(),
                    }
                );
            } else {
                // Property agents receive metadata only.
                io.to(propertyRoom).emit(
                    'notification:visitor-message',
                    notificationData
                );

                // Admins can access every conversation.
                io.to(adminRoom).emit(
                    'notification:visitor-message',
                    {
                        ...notificationData,
                        message: message.toObject(),
                    }
                );
            }
        }

        callback({
            success: true,
            message: 'Message sent successfully.',
            data: message.toObject(),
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
// TYPING INDICATOR
// ==========================================

const handleTyping = async (
    socket,
    data,
    isTyping
) => {
    try {
        const { conversationId } = data || {};

        if (
            typeof conversationId !== 'string' ||
            !/^[a-f\d]{24}$/i.test(conversationId)
        ) {
            return;
        }

        if (!(await isSocketPropertyActive(socket))) {
            socket.disconnect(true);
            return;
        }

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

                socket
                    .to(assignedAgentRoom)
                    .to(adminRoom)
                    .emit('typing:update', {
                        conversationId,
                        role: 'visitor',
                        isTyping,
                    });

                return;
            }

            const propertyRoom = getPropertyRoom(
                socket.data.organizationId,
                socket.data.propertyId
            );

            socket.to(propertyRoom).emit(
                'typing:update',
                {
                    conversationId,
                    role: 'visitor',
                    isTyping,
                }
            );

            return;
        }

        if (socket.data.role === 'agent') {
            if (!canAgentAccessConversation(socket, conversation)) {
                return;
            }

            socket.to(visitorRoom).emit(
                'typing:update',
                {
                    conversationId,
                    role: 'agent',
                    isTyping,
                }
            );
        }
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

    if (!(await isSocketPropertyActive(socket))) {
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
            widget: socket.data.widgetId,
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

    if (!visitor) {
        throw new Error('Visitor record no longer exists.');
    }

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

            // Another tab or device is still connected.
            if (activeSockets.length > 0) return;

            const lastSeen = new Date();

            const visitor = await Visitor.findOneAndUpdate(
                {
                    _id: socket.data.visitorMongoId,
                    organization: socket.data.organizationId,
                    property: socket.data.propertyId,
                    widget: socket.data.widgetId,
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
            if (socket.data.role === 'agent') {
                const propertyRoom = getPropertyRoom(
                    socket.data.organizationId,
                    socket.data.propertyId
                );

                await socket.join(propertyRoom);

                await socket.join(
                    getAgentRoom(socket.data.userId)
                );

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
                });
            }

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
        // CONVERSATION JOIN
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
        // SEND MESSAGE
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
        // TYPING
        // ==================================

        socket.on('typing:start', (data) => {
            void handleTyping(socket, data, true);
        });

        socket.on('typing:stop', (data) => {
            void handleTyping(socket, data, false);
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