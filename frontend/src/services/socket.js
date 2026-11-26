
import { io } from 'socket.io-client';

const SOCKET_URL =
    import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

let socket = null;

// ==========================================
// CONNECT AGENT
// ==========================================

export const connectAgentSocket = (propertyId) => {
    if (!propertyId) {
        throw new Error('Property ID is required.');
    }

    // Reuse the existing agent socket for the same property.
    if (
        socket &&
        socket.auth?.role === 'agent' &&
        socket.auth?.propertyId === propertyId
    ) {
        // Reconnect only if manually disconnected.
        if (!socket.connected && !socket.active) {
            socket.connect();
        }

        return socket;
    }

    // Disconnect the previous socket if property changes.
    if (socket) {
        socket.disconnect();
        socket = null;
    }

    socket = io(SOCKET_URL, {
        withCredentials: true,
        autoConnect: false,
        transports: ['websocket', 'polling'],
        auth: {
            role: 'agent',
            propertyId,
        },
    });

    socket.connect();

    return socket;
};

// ==========================================
// CONNECT VISITOR
// ==========================================

export const connectVisitorSocket = ({
    publicKey,
    visitorId,
    currentPage,
}) => {
    if (!publicKey || !visitorId || !currentPage) {
        throw new Error(
            'publicKey, visitorId and currentPage are required.'
        );
    }

    if (socket) {
        socket.disconnect();
        socket = null;
    }

    socket = io(SOCKET_URL, {
        autoConnect: false,
        transports: ['websocket', 'polling'],
        auth: {
            role: 'visitor',
            publicKey,
            visitorId,
            currentPage,
        },
    });

    socket.connect();

    return socket;
};

// ==========================================
// GET CURRENT SOCKET
// ==========================================

export const getSocket = () => socket;

// ==========================================
// DISCONNECT SOCKET
// ==========================================

export const disconnectSocket = () => {
    if (socket) {
        socket.disconnect();
        socket = null;
    }
};
