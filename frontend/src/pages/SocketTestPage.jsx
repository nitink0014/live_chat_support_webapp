
import { useState, useEffect } from 'react';

import {
    connectAgentSocket,
    disconnectSocket,
    getSocket,
} from '../services/socket';

import api from '../services/api';

// Merge messages and prevent duplicates.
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

const SocketTestPage = () => {
    const propertyId = '6b067785767bbfea20019002';

    const [conversationId, setConversationId] = useState(
        '6b06909e6365e873686b0664'
    );

    const [status, setStatus] = useState('Disconnected');
    const [socketId, setSocketId] = useState('');
    const [message, setMessage] = useState('');
    const [messages, setMessages] = useState([]);
    const [joined, setJoined] = useState(false);
    const [error, setError] = useState('');
    const [historyLoading, setHistoryLoading] = useState(false);

    useEffect(() => {
        return () => disconnectSocket();
    }, []);

    // Fetch existing conversation messages from MongoDB.
    const loadConversationHistory = async () => {
        if (!conversationId.trim()) {
            setError('Conversation ID is required.');
            return;
        }

        setHistoryLoading(true);

        try {
            const response = await api.get(
                `/conversations/${conversationId.trim()}/messages`,
                {
                    headers: {
                        'x-property-id': propertyId,
                    },
                }
            );

            const historyMessages = response.data.messages || [];

            // Keep any live messages received while history was loading.
            setMessages((previous) =>
                mergeMessages(historyMessages, previous)
            );

            console.log(
                'Agent conversation history loaded:',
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

    // Connect agent socket.
    const handleConnect = () => {
        disconnectSocket();

        setStatus('Connecting...');
        setSocketId('');
        setJoined(false);
        setMessages([]);
        setError('');

        try {
            const socket = connectAgentSocket(propertyId);

            socket.on('connect', () => {
                setStatus('Connected successfully!');
                setSocketId(socket.id);
            });

            socket.on('connect_error', (err) => {
                setStatus(`Connection failed: ${err.message}`);
                setError(err.message);
            });

            socket.on('disconnect', (reason) => {
                setStatus(`Disconnected: ${reason}`);
                setSocketId('');
                setJoined(false);
            });

            // Receive new real-time messages.
            socket.on('message:new', (newMessage) => {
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
            setStatus(`Error: ${err.message}`);
            setError(err.message);
        }
    };

    // Join conversation and load history.
    const handleJoinConversation = () => {
        const socket = getSocket();

        if (!socket?.connected) {
            setError('Connect the agent socket first.');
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

                    console.log('Conversation joined:', response);

                    // Load previously stored messages.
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

    // Send agent message.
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

                    console.log('Message sent:', response.data);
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
            <div className="max-w-2xl mx-auto bg-white rounded-xl shadow p-6">

                <h1 className="text-2xl font-bold mb-5">
                    Agent Socket.IO Test
                </h1>

                <div className="bg-gray-100 p-4 rounded-lg mb-5">
                    <p>
                        <strong>Status:</strong> {status}
                    </p>

                    {socketId && (
                        <p className="mt-2 text-sm break-all">
                            <strong>Socket ID:</strong> {socketId}
                        </p>
                    )}

                    {historyLoading && (
                        <p className="text-blue-600 text-sm mt-2">
                            Loading conversation history...
                        </p>
                    )}
                </div>

                <div className="flex gap-3">
                    <button
                        onClick={handleConnect}
                        disabled={status === 'Connecting...'}
                        className="bg-blue-600 text-white px-4 py-2 rounded-lg disabled:opacity-50"
                    >
                        Connect Agent
                    </button>

                    <button
                        onClick={() => {
                            disconnectSocket();
                            setStatus('Disconnected');
                            setSocketId('');
                            setJoined(false);
                        }}
                        className="bg-red-600 text-white px-4 py-2 rounded-lg"
                    >
                        Disconnect
                    </button>
                </div>

                <hr className="my-6" />

                <h2 className="text-lg font-semibold mb-3">
                    Conversation
                </h2>

                <input
                    value={conversationId}
                    onChange={(e) => setConversationId(e.target.value)}
                    placeholder="Conversation ID"
                    className="w-full border rounded-lg p-3 mb-3"
                />

                <button
                    onClick={handleJoinConversation}
                    disabled={!socketId || joined || historyLoading}
                    className="bg-green-600 text-white px-4 py-2 rounded-lg disabled:opacity-50"
                >
                    {joined ? 'Joined' : 'Join Conversation'}
                </button>

                <div className="border rounded-lg p-4 mt-5 min-h-48 max-h-80 overflow-y-auto">

                    {historyLoading && messages.length === 0 ? (
                        <p className="text-gray-500 text-center">
                            Loading messages...
                        </p>
                    ) : messages.length === 0 ? (
                        <p className="text-gray-500 text-center">
                            No messages received yet.
                        </p>
                    ) : (
                        messages.map((item, index) => (
                            <div
                                key={item._id || index}
                                className={`mb-3 p-3 rounded-lg ${
                                    item.senderType === 'agent'
                                        ? 'bg-blue-100 ml-8'
                                        : 'bg-gray-100 mr-8'
                                }`}
                            >
                                <p className="text-xs text-gray-500 mb-1">
                                    {item.senderType === 'agent'
                                        ? 'You (Agent)'
                                        : 'Visitor'}
                                </p>

                                <p className="break-words">
                                    {item.content}
                                </p>

                                {item.createdAt && (
                                    <p className="text-xs text-gray-400 mt-1 text-right">
                                        {new Date(
                                            item.createdAt
                                        ).toLocaleTimeString([], {
                                            hour: '2-digit',
                                            minute: '2-digit',
                                        })}
                                    </p>
                                )}
                            </div>
                        ))
                    )}
                </div>

                <div className="flex gap-2 mt-4">
                    <input
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSendMessage();
                        }}
                        placeholder="Type a message..."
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

                {error && (
                    <p className="text-red-600 text-sm mt-3">
                        {error}
                    </p>
                )}
            </div>
        </div>
    );
};

export default SocketTestPage;
