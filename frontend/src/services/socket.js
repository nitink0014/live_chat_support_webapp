
import { io } from 'socket.io-client';

const SOCKET_URL =
    import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

let agentSocket = null;
let visitorSocket = null;

// ==========================================
// CONNECT AGENT
// ==========================================

export const connectAgentSocket = (propertyId) => {
    if (!propertyId) {
        throw new Error('Property ID is required.');
    }

    const normalizedPropertyId = String(propertyId);

    // Reuse existing agent socket for the same property.
    if (
        agentSocket &&
        agentSocket.auth?.role === 'agent' &&
        String(agentSocket.auth?.propertyId) === normalizedPropertyId
    ) {
        if (!agentSocket.connected && !agentSocket.active) {
            agentSocket.connect();
        }

        return agentSocket;
    }

    // Disconnect old agent connection if property changes.
    if (agentSocket) {
        agentSocket.disconnect();
        agentSocket = null;
    }

    agentSocket = io(SOCKET_URL, {
        withCredentials: true,
        autoConnect: false,
        transports: ['websocket', 'polling'],
        auth: {
            role: 'agent',
            propertyId: normalizedPropertyId,
        },
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
    });

    agentSocket.connect();

    return agentSocket;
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

    // Reuse visitor connection if identity is unchanged.
    if (
        visitorSocket &&
        visitorSocket.auth?.role === 'visitor' &&
        visitorSocket.auth?.publicKey === publicKey &&
        visitorSocket.auth?.visitorId === visitorId
    ) {
        visitorSocket.auth.currentPage = currentPage;

        if (!visitorSocket.connected && !visitorSocket.active) {
            visitorSocket.connect();
        }

        return visitorSocket;
    }

    // Disconnect previous visitor connection.
    if (visitorSocket) {
        visitorSocket.disconnect();
        visitorSocket = null;
    }

    visitorSocket = io(SOCKET_URL, {
        autoConnect: false,
        transports: ['websocket', 'polling'],
        auth: {
            role: 'visitor',
            publicKey,
            visitorId,
            currentPage,
        },
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
    });

    visitorSocket.connect();

    return visitorSocket;
};

// ==========================================
// GET CURRENT SOCKET
// ==========================================

export const getSocket = (role = 'agent') => {
    return role === 'visitor'
        ? visitorSocket
        : agentSocket;
};

// ==========================================
// DISCONNECT AGENT SOCKET
// ==========================================

export const disconnectAgentSocket = () => {
    if (agentSocket) {
        agentSocket.disconnect();
        agentSocket = null;
    }
};

// ==========================================
// DISCONNECT VISITOR SOCKET
// ==========================================

export const disconnectVisitorSocket = () => {
    if (visitorSocket) {
        visitorSocket.disconnect();
        visitorSocket = null;
    }
};

// ==========================================
// DISCONNECT ALL SOCKETS
// ==========================================

export const disconnectSocket = () => {
    disconnectAgentSocket();
    disconnectVisitorSocket();
};
