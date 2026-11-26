
import { io } from 'socket.io-client';

const SOCKET_URL =
    import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

export const createVisitorSocket = ({
    publicKey,
    visitorId,
    currentPage,
}) => {
    if (!publicKey || !visitorId || !currentPage) {
        throw new Error(
            'publicKey, visitorId and currentPage are required.'
        );
    }

    const socket = io(SOCKET_URL, {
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
