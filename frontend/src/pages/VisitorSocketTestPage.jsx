
import { useState, useEffect } from 'react';

import {
    connectVisitorSocket,
    disconnectSocket,
    getSocket,
} from '../services/socket';

import api from '../services/api';

// Merge messages and remove duplicates using MongoDB message IDs.
const mergeMessages = (...messageGroups) => {
    const messageMap = new Map();

    messageGroups.flat().forEach((message) => {
        if (message?._id) {
            messageMap.set(message._id, message);
        }
    });

    return Array.from(messageMap.values()).sort(
        (a, b) =>
            new Date(a.createdAt).getTime() -
            new Date(b.createdAt).getTime()
    );
};

const VisitorSocketTestPage = () => {
    const [publicKey, setPublicKey] = useState('');

    const [visitorId, setVisitorId] = useState(
        '6b068c101201d9c089a908b5'
    );

    const [currentPage, setCurrentPage] = useState(
        window.location.href
    );

    const [conversationId, setConversationId] = useState(
        '6b06909e6365e873686b0664'
    );

    const [status, setStatus] = useState('Disconnected');
    const [socketId, setSocketId] = useState('');
    const [error, setError] = useState('');
    const [joined, setJoined] = useState(false);

    const [message, setMessage] = useState('');
    const [messages, setMessages] = useState([]);
    const [historyLoading, setHistoryLoading] = useState(false);

    useEffect(() => {
        return () => disconnectSocket();
    }, []);

    // Fetch previously saved messages from MongoDB.
    const loadConversationHistory = async () => {
        if (!conversationId.trim()) {
            setError('Conversation ID is required.');
            return;
        }

        setHistoryLoading(true);

        try {
            const response = await api.get(
                `/conversations/visitor/${conversationId.trim()}/messages`,
                {
                    params: {
                        publicKey: publicKey.trim(),
                        visitorId: visitorId.trim(),
                    },
                }
            );

            const historyMessages = response.data.messages || [];

            // Preserve any live messages received while history was loading.
            setMessages((previous) =>
                mergeMessages(historyMessages, previous)
            );

            console.log(
                'Visitor message history loaded:',
                historyMessages
            );
        } catch (err) {
            console.error('History loading error:', err);

            setError(
                err.response?.data?.message ||
                'Unable to load conversation history.'
            );
        } finally {
            setHistoryLoading(false);
        }
    };

    // Connect visitor socket.
    const handleConnect = () => {
        disconnectSocket();

        setStatus('Connecting...');
        setSocketId('');
        setError('');
        setJoined(false);
        setMessages([]);

        try {
            const socket = connectVisitorSocket({
                publicKey: publicKey.trim(),
                visitorId: visitorId.trim(),
                currentPage: currentPage.trim(),
            });

            socket.on('connect', () => {
                setStatus('Connected successfully!');
                setSocketId(socket.id);

                console.log('Visitor connected:', socket.id);
            });

            socket.on('connect_error', (err) => {
                setStatus('Connection failed');
                setError(err.message);
            });

            socket.on('disconnect', (reason) => {
                setStatus('Disconnected');
                setSocketId('');
                setJoined(false);

                console.log('Visitor disconnected:', reason);
            });

            socket.on('conversation:joined', (data) => {
                console.log('Conversation joined:', data);
            });

            // Receive new real-time messages.
            socket.on('message:new', (newMessage) => {
                console.log('Visitor received message:', newMessage);

                const incomingConversationId =
                    typeof newMessage.conversation === 'object'
                        ? newMessage.conversation?._id
                        : newMessage.conversation;

                if (
                    incomingConversationId &&
                    incomingConversationId !== conversationId.trim()
                ) {
                    return;
                }

                setMessages((previous) =>
                    mergeMessages(previous, [newMessage])
                );
            });

        } catch (err) {
            setStatus('Connection failed');
            setError(err.message);
        }
    };

    // Join conversation and load previous messages.
    const handleJoinConversation = () => {
        const socket = getSocket();

        if (!socket?.connected) {
            setError('Connect visitor first.');
            return;
        }

        if (!conversationId.trim()) {
            setError('Conversation ID is required.');
            return;
        }

        setError('');

        socket.emit(
            'conversation:join',
            {
                conversationId: conversationId.trim(),
            },
            async (response) => {
                if (response?.success) {
                    setJoined(true);
                    setError('');

                    console.log(
                        'Visitor joined conversation:',
                        response
                    );

                    // Load messages already stored in MongoDB.
                    await loadConversationHistory();
                } else {
                    setJoined(false);

                    setError(
                        response?.message ||
                        'Unable to join conversation.'
                    );
                }
            }
        );
    };

    // Send visitor message.
    const handleSendMessage = () => {
        const socket = getSocket();

        if (!socket?.connected || !joined) {
            setError('Connect and join the conversation first.');
            return;
        }

        if (!message.trim()) return;

        setError('');

        socket.emit(
            'message:send',
            {
                conversationId: conversationId.trim(),
                content: message.trim(),
            },
            (response) => {
                if (response?.success) {
                    setMessage('');
                    setError('');

                    console.log(
                        'Visitor message sent:',
                        response.data
                    );
                } else {
                    setError(
                        response?.message ||
                        'Message sending failed.'
                    );
                }
            }
        );
    };

    return (
        <div className="min-h-screen bg-gray-100 p-6">
            <div className="max-w-2xl mx-auto bg-white rounded-xl shadow-lg p-6">

                <h1 className="text-2xl font-bold text-gray-800">
                    Visitor Live Chat Test
                </h1>

                <p className="text-gray-500 mt-2 mb-6">
                    Test real-time visitor and agent messaging.
                </p>

                {/* Connection Details */}
                <div className="border rounded-lg p-4 mb-5 space-y-4">

                    <div>
                        <label className="block font-medium mb-2">
                            Widget Public Key
                        </label>

                        <input
                            value={publicKey}
                            onChange={(e) => setPublicKey(e.target.value)}
                            placeholder="Enter widget public key"
                            className="w-full border rounded-lg p-3"
                        />
                    </div>

                    <div>
                        <label className="block font-medium mb-2">
                            Visitor ID
                        </label>

                        <input
                            value={visitorId}
                            onChange={(e) => setVisitorId(e.target.value)}
                            className="w-full border rounded-lg p-3"
                        />
                    </div>

                    <div>
                        <label className="block font-medium mb-2">
                            Current Page URL
                        </label>

                        <input
                            value={currentPage}
                            onChange={(e) => setCurrentPage(e.target.value)}
                            className="w-full border rounded-lg p-3"
                        />
                    </div>

                    <div>
                        <label className="block font-medium mb-2">
                            Conversation ID
                        </label>

                        <input
                            value={conversationId}
                            onChange={(e) => setConversationId(e.target.value)}
                            className="w-full border rounded-lg p-3"
                        />
                    </div>

                    <div className="bg-gray-50 border rounded-lg p-3">
                        <p>
                            <strong>Status:</strong> {status}
                        </p>

                        {socketId && (
                            <p className="text-sm text-gray-500 mt-2 break-all">
                                <strong>Socket ID:</strong> {socketId}
                            </p>
                        )}

                        {error && (
                            <p className="text-red-600 text-sm mt-2">
                                {error}
                            </p>
                        )}
                    </div>

                    <div className="flex gap-3">
                        <button
                            onClick={handleConnect}
                            disabled={
                                !publicKey.trim() ||
                                !visitorId.trim() ||
                                !currentPage.trim() ||
                                status === 'Connecting...'
                            }
                            className="flex-1 bg-blue-600 text-white rounded-lg p-3 disabled:opacity-50"
                        >
                            Connect Visitor
                        </button>

                        <button
                            onClick={() => {
                                disconnectSocket();
                                setStatus('Disconnected');
                                setSocketId('');
                                setJoined(false);
                            }}
                            className="flex-1 bg-red-600 text-white rounded-lg p-3"
                        >
                            Disconnect
                        </button>
                    </div>

                    <button
                        onClick={handleJoinConversation}
                        disabled={!socketId || joined || historyLoading}
                        className="w-full bg-green-600 text-white rounded-lg p-3 disabled:opacity-50"
                    >
                        {joined
                            ? 'Conversation Joined'
                            : 'Join Conversation'}
                    </button>
                </div>

                {/* Chat Box */}
                <div className="border rounded-xl overflow-hidden">

                    <div className="bg-blue-600 text-white p-4">
                        <h2 className="font-semibold">
                            Chat with Support
                        </h2>

                        <p className="text-sm text-blue-100">
                            {historyLoading
                                ? 'Loading previous messages...'
                                : joined
                                    ? 'Conversation active'
                                    : 'Not joined'}
                        </p>
                    </div>

                    <div className="h-80 overflow-y-auto p-4 bg-gray-50">

                        {historyLoading && messages.length === 0 ? (
                            <p className="text-gray-400 text-center mt-20">
                                Loading messages...
                            </p>
                        ) : messages.length === 0 ? (
                            <p className="text-gray-400 text-center mt-20">
                                No messages yet. Start a conversation!
                            </p>
                        ) : (
                            messages.map((item, index) => (
                                <div
                                    key={item._id || index}
                                    className={`mb-3 flex ${
                                        item.senderType === 'visitor'
                                            ? 'justify-end'
                                            : 'justify-start'
                                    }`}
                                >
                                    <div
                                        className={`max-w-[80%] p-3 rounded-xl ${
                                            item.senderType === 'visitor'
                                                ? 'bg-blue-600 text-white'
                                                : 'bg-white border text-gray-800'
                                        }`}
                                    >
                                        <p className="text-xs opacity-70 mb-1">
                                            {item.senderType === 'visitor'
                                                ? 'You'
                                                : 'Support Agent'}
                                        </p>

                                        <p className="break-words">
                                            {item.content}
                                        </p>

                                        {item.createdAt && (
                                            <p className="text-[10px] opacity-60 mt-1 text-right">
                                                {new Date(
                                                    item.createdAt
                                                ).toLocaleTimeString([], {
                                                    hour: '2-digit',
                                                    minute: '2-digit',
                                                })}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            ))
                        )}

                    </div>

                    <div className="p-3 border-t flex gap-2">
                        <input
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    handleSendMessage();
                                }
                            }}
                            placeholder="Type your message..."
                            disabled={!joined}
                            className="flex-1 border rounded-lg p-3 disabled:bg-gray-100"
                        />

                        <button
                            onClick={handleSendMessage}
                            disabled={!joined || !message.trim()}
                            className="bg-blue-600 text-white px-5 rounded-lg disabled:opacity-50"
                        >
                            Send
                        </button>
                    </div>

                </div>
            </div>
        </div>
    );
};

export default VisitorSocketTestPage;
