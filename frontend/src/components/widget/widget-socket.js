
import { io } from 'socket.io-client';

export function connectWidgetVisitorSocket({
    socketUrl,
    publicKey,
    visitorId,
    currentPage,
}) {
    if (!socketUrl || !publicKey || !visitorId || !currentPage) {
        throw new Error('Widget socket configuration is incomplete.');
    }

    const socket = io(socketUrl, {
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
}
