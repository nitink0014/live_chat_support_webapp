
import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from 'react';

import {
    MessageCircle,
    X,
    Send,
} from 'lucide-react';

import { connectVisitorSocket } from '../../services/socket';

function getVisitorIdentity(publicKey) {
    const visitorKey = `chat_support_visitor_${publicKey}`;
    const browserKey = `chat_support_browser_${publicKey}`;

    let visitorId = localStorage.getItem(visitorKey);
    let browserId = localStorage.getItem(browserKey);

    if (!visitorId) {
        visitorId = crypto.randomUUID();
        localStorage.setItem(visitorKey, visitorId);
    }

    if (!browserId) {
        browserId = crypto.randomUUID();
        localStorage.setItem(browserKey, browserId);
    }

    return { visitorId, browserId };
}

function getStorageKeys(publicKey) {
    return {
        name: `chat_support_name_${publicKey}`,
        email: `chat_support_email_${publicKey}`,
        conversation: `chat_support_conversation_${publicKey}`,
        messages: `chat_support_messages_${publicKey}`,
    };
}

function getDeviceType() {
    const ua = navigator.userAgent;

    if (/tablet|ipad/i.test(ua)) return 'tablet';
    if (/mobile|android|iphone/i.test(ua)) return 'mobile';

    return 'desktop';
}

function mergeMessages(existingMessages, newMessages) {
    const messageMap = new Map();

    [...existingMessages, ...newMessages].forEach((message) => {
        if (message?._id) {
            messageMap.set(message._id, message);
        }
    });

    return Array.from(messageMap.values()).sort((a, b) => {
        return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
    });
}

function VisitorChatWidget({
    widget,
    apiUrl: apiUrlProp,
    connectSocket = connectVisitorSocket,
}) {
    const [isOpen, setIsOpen] = useState(false);
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');

    const [loading, setLoading] = useState(false);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState('');

    const [conversationId, setConversationId] = useState(null);
    const [chatStarted, setChatStarted] = useState(false);

    const [messages, setMessages] = useState([]);
    const [messageInput, setMessageInput] = useState('');

    const [isAgentTyping, setIsAgentTyping] = useState(false);

    const messagesEndRef = useRef(null);
    const socketRef = useRef(null);
    const conversationIdRef = useRef(null);

    const agentTypingTimeoutRef = useRef(null);
    const visitorTypingTimeoutRef = useRef(null);
    const isVisitorTypingRef = useRef(false);

    const appearance = widget?.appearance || {};

    const primaryColor = appearance.primaryColor || '#2563eb';

    const position =
        appearance.position === 'bottom-right'
            ? 'chat-widget-right'
            : 'chat-widget-left';

    const apiUrl = (
        apiUrlProp ||
        import.meta.env.VITE_API_URL ||
        'http://localhost:5000/api'
    ).replace(/\/+$/, '');

    const publicKey = widget?.publicKey;

    const storageKeys = publicKey
        ? getStorageKeys(publicKey)
        : null;

    // Keep latest conversation ID
    useEffect(() => {
        conversationIdRef.current = conversationId;
    }, [conversationId]);

    // Stop visitor typing
    const stopVisitorTyping = useCallback(() => {
        if (visitorTypingTimeoutRef.current) {
            clearTimeout(visitorTypingTimeoutRef.current);
            visitorTypingTimeoutRef.current = null;
        }

        if (!isVisitorTypingRef.current) return;

        const socket = socketRef.current;
        const activeConversationId = conversationIdRef.current;

        if (socket?.connected && activeConversationId) {
            socket.emit('typing:stop', {
                conversationId: activeConversationId,
            });
        }

        isVisitorTypingRef.current = false;
    }, []);

    // Handle visitor typing
    const handleVisitorTyping = useCallback((value) => {
        const socket = socketRef.current;
        const activeConversationId = conversationIdRef.current;

        if (!socket?.connected || !activeConversationId) return;

        if (!value.trim()) {
            stopVisitorTyping();
            return;
        }

        if (!isVisitorTypingRef.current) {
            socket.emit('typing:start', {
                conversationId: activeConversationId,
            });

            isVisitorTypingRef.current = true;
        }

        if (visitorTypingTimeoutRef.current) {
            clearTimeout(visitorTypingTimeoutRef.current);
        }

        visitorTypingTimeoutRef.current = setTimeout(() => {
            stopVisitorTyping();
        }, 1000);
    }, [stopVisitorTyping]);

    // Save messages to local cache
    useEffect(() => {
        if (!storageKeys || !conversationId || !chatStarted) return;

        try {
            localStorage.setItem(
                storageKeys.messages,
                JSON.stringify(messages)
            );

            localStorage.setItem(
                storageKeys.conversation,
                conversationId
            );
        } catch (err) {
            console.error('Unable to cache chat messages:', err);
        }
    }, [
        messages,
        conversationId,
        chatStarted,
        storageKeys?.messages,
        storageKeys?.conversation,
    ]);

    // Fetch messages from backend
    const fetchMessages = useCallback(async () => {
        if (!conversationId || !publicKey) return;

        try {
            const { visitorId } = getVisitorIdentity(publicKey);

            const response = await fetch(
                `${apiUrl}/conversations/visitor/${conversationId}/messages?publicKey=${encodeURIComponent(publicKey)}&visitorId=${encodeURIComponent(visitorId)}`
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    data.message || 'Unable to load saved messages.'
                );
            }

            const serverMessages = Array.isArray(data.messages)
                ? data.messages
                : [];

            setMessages((previous) =>
                mergeMessages(previous, serverMessages)
            );

            setError('');
        } catch (err) {
            console.error('Message history error:', err);

            setError(
                err.message || 'Unable to load message history.'
            );
        }
    }, [apiUrl, conversationId, publicKey]);

    // Track visitor
    const trackVisitor = async (visitorId, browserId) => {
        const visitorData = {
            publicKey,
            visitorId,
            browserId,
            currentPage: window.location.href,
            referrer: document.referrer || '',
            userAgent: navigator.userAgent,
            browserName: 'Unknown',
            browserVersion: 'Unknown',
            operatingSystem: navigator.platform || 'Unknown',
            operatingSystemVersion: 'Unknown',
            device: getDeviceType(),
        };

        const response = await fetch(`${apiUrl}/visitors/track`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(visitorData),
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Unable to track visitor.');
        }

        return data;
    };

    // Identify visitor
    const identifyVisitor = async (visitorId, visitorName, visitorEmail) => {
        const response = await fetch(`${apiUrl}/visitors/identify`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                publicKey,
                visitorId,
                name: visitorName,
                email: visitorEmail,
            }),
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(
                data.message || 'Unable to save visitor details.'
            );
        }

        return data;
    };

    // Create or restore conversation
    const createOrGetConversation = async (visitorId) => {
        const response = await fetch(`${apiUrl}/conversations`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                publicKey,
                visitorId,
            }),
        });

        const data = await response.json();

        if (
            !response.ok ||
            !data.success ||
            !data.conversation?._id
        ) {
            throw new Error(
                data.message || 'Unable to restore conversation.'
            );
        }

        return data.conversation;
    };

    // Restore conversation after refresh
    useEffect(() => {
        if (!publicKey || !storageKeys) return;

        let cancelled = false;

        const restoreConversation = async () => {
            const savedName = localStorage.getItem(storageKeys.name);
            const savedEmail = localStorage.getItem(storageKeys.email);

            const savedConversationId = localStorage.getItem(
                storageKeys.conversation
            );

            if (!savedName || !savedEmail) return;

            try {
                setLoading(true);
                setError('');

                setName(savedName);
                setEmail(savedEmail);

                const cachedMessages = localStorage.getItem(
                    storageKeys.messages
                );

                if (cachedMessages) {
                    try {
                        const parsedMessages = JSON.parse(cachedMessages);

                        if (Array.isArray(parsedMessages)) {
                            setMessages(parsedMessages);
                        }
                    } catch {
                        localStorage.removeItem(storageKeys.messages);
                    }
                }

                const { visitorId, browserId } =
                    getVisitorIdentity(publicKey);

                await trackVisitor(visitorId, browserId);

                const conversation = await createOrGetConversation(
                    visitorId
                );

                if (cancelled) return;

                setConversationId(conversation._id);
                conversationIdRef.current = conversation._id;

                localStorage.setItem(
                    storageKeys.conversation,
                    conversation._id
                );

                setChatStarted(true);

                if (
                    savedConversationId &&
                    savedConversationId !== conversation._id
                ) {
                    setMessages([]);
                }
            } catch (err) {
                console.error('Conversation restore error:', err);

                if (!cancelled) {
                    setError(
                        err.message || 'Unable to restore conversation.'
                    );
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        restoreConversation();

        return () => {
            cancelled = true;
        };
    }, [publicKey]);

    // Load database history
    useEffect(() => {
        if (!chatStarted || !conversationId) return;

        fetchMessages();
    }, [chatStarted, conversationId, fetchMessages]);

    // Connect visitor socket
    useEffect(() => {
        if (!chatStarted || !conversationId || !publicKey) return;

        let active = true;

        const { visitorId } = getVisitorIdentity(publicKey);

        const socket = connectSocket({
            publicKey,
            visitorId,
            currentPage: window.location.href,
        });

        socketRef.current = socket;

        const joinConversation = () => {
            if (!active) return;

            socket.emit(
                'conversation:join',
                { conversationId },
                (response) => {
                    if (!active) return;

                    if (!response?.success) {
                        console.error(
                            'Conversation join error:',
                            response?.message
                        );

                        setError(
                            response?.message ||
                            'Unable to join conversation.'
                        );

                        return;
                    }

                    console.log('Visitor joined conversation');
                    setError('');
                    fetchMessages();
                }
            );
        };

        const handleNewMessage = (newMessage) => {
            if (!active || !newMessage) return;

            const incomingConversationId =
                typeof newMessage.conversation === 'object'
                    ? newMessage.conversation?._id
                    : newMessage.conversation;

            if (incomingConversationId !== conversationId) return;

            setMessages((previous) =>
                mergeMessages(previous, [newMessage])
            );

            setIsAgentTyping(false);

            if (agentTypingTimeoutRef.current) {
                clearTimeout(agentTypingTimeoutRef.current);
                agentTypingTimeoutRef.current = null;
            }
        };

        const handleTypingUpdate = (data) => {
            if (!active || !data) return;
            if (data.conversationId !== conversationId) return;
            if (data.role !== 'agent') return;

            setIsAgentTyping(Boolean(data.isTyping));

            if (agentTypingTimeoutRef.current) {
                clearTimeout(agentTypingTimeoutRef.current);
                agentTypingTimeoutRef.current = null;
            }

            if (data.isTyping) {
                agentTypingTimeoutRef.current = setTimeout(() => {
                    setIsAgentTyping(false);
                }, 3000);
            }
        };

        const handleDisconnect = () => {
            if (!active) return;

            isVisitorTypingRef.current = false;

            if (visitorTypingTimeoutRef.current) {
                clearTimeout(visitorTypingTimeoutRef.current);
                visitorTypingTimeoutRef.current = null;
            }

            setIsAgentTyping(false);
        };

        const handleConnectError = (err) => {
            if (!active) return;

            console.error('Visitor socket error:', err.message);

            setError(
                'Live connection unavailable. Your saved messages can still be loaded.'
            );
        };

        socket.on('connect', joinConversation);
        socket.on('disconnect', handleDisconnect);
        socket.on('message:new', handleNewMessage);
        socket.on('typing:update', handleTypingUpdate);
        socket.on('connect_error', handleConnectError);

        if (socket.connected) joinConversation();

        return () => {
            active = false;

            socket.off('connect', joinConversation);
            socket.off('disconnect', handleDisconnect);
            socket.off('message:new', handleNewMessage);
            socket.off('typing:update', handleTypingUpdate);
            socket.off('connect_error', handleConnectError);

            if (agentTypingTimeoutRef.current) {
                clearTimeout(agentTypingTimeoutRef.current);
                agentTypingTimeoutRef.current = null;
            }

            if (visitorTypingTimeoutRef.current) {
                clearTimeout(visitorTypingTimeoutRef.current);
                visitorTypingTimeoutRef.current = null;
            }

            if (isVisitorTypingRef.current && socket.connected) {
                socket.emit('typing:stop', { conversationId });
            }

            isVisitorTypingRef.current = false;
            setIsAgentTyping(false);

            if (socketRef.current === socket) {
                socketRef.current = null;
                socket.disconnect();
            }
        };
    }, [
        chatStarted,
        conversationId,
        publicKey,
        fetchMessages,
        connectSocket,
    ]);

    // Scroll to latest message
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({
            behavior: 'smooth',
        });
    }, [messages, isAgentTyping]);

    // Start chat
    const handleStartChat = async (event) => {
        event.preventDefault();

        try {
            setLoading(true);
            setError('');

            const visitorName = name.trim();
            const visitorEmail = email.trim();

            if (!visitorName || !visitorEmail) {
                throw new Error('Please enter your name and email.');
            }

            const { visitorId, browserId } =
                getVisitorIdentity(publicKey);

            await trackVisitor(visitorId, browserId);

            await identifyVisitor(
                visitorId,
                visitorName,
                visitorEmail
            );

            const conversation = await createOrGetConversation(visitorId);

            localStorage.setItem(storageKeys.name, visitorName);
            localStorage.setItem(storageKeys.email, visitorEmail);
            localStorage.setItem(
                storageKeys.conversation,
                conversation._id
            );
            localStorage.setItem(
                storageKeys.messages,
                JSON.stringify([])
            );

            setName(visitorName);
            setEmail(visitorEmail);
            setMessages([]);
            setIsAgentTyping(false);

            setConversationId(conversation._id);
            conversationIdRef.current = conversation._id;

            setChatStarted(true);
        } catch (err) {
            console.error('Start chat error:', err);

            setError(
                err.message || 'Unable to start conversation.'
            );
        } finally {
            setLoading(false);
        }
    };

    // Send message
    const handleSendMessage = (event) => {
        event.preventDefault();

        const content = messageInput.trim();
        const socket = socketRef.current;

        if (!content || !conversationId || sending) return;

        if (content.length > 5000) {
            setError('Message cannot exceed 5000 characters.');
            return;
        }

        if (!socket || !socket.connected) {
            setError(
                'Chat server is disconnected. Please try again.'
            );
            return;
        }

        stopVisitorTyping();
        setSending(true);
        setError('');

        socket.emit(
            'message:send',
            { conversationId, content },
            (response) => {
                if (!response?.success) {
                    setError(
                        response?.message || 'Unable to send message.'
                    );

                    setSending(false);
                    return;
                }

                if (response.data) {
                    setMessages((previous) =>
                        mergeMessages(previous, [response.data])
                    );
                }

                setMessageInput('');
                setSending(false);
            }
        );
    };

    // Cleanup visitor typing
    useEffect(() => {
        return () => {
            stopVisitorTyping();

            if (visitorTypingTimeoutRef.current) {
                clearTimeout(visitorTypingTimeoutRef.current);
            }

            if (agentTypingTimeoutRef.current) {
                clearTimeout(agentTypingTimeoutRef.current);
            }
        };
    }, [stopVisitorTyping]);

    if (!widget) return null;

    return (
        <div className={`chat-widget ${position}`}>

            {isOpen && (
                <div className="chat-window">

                    {/* Header */}
                    <div
                        className="chat-header"
                        style={{ backgroundColor: primaryColor }}
                    >
                        <div>
                            <h3 className="chat-header-title">
                                {widget.name}
                            </h3>

                            <p className="chat-header-subtitle">
                                We typically reply shortly
                            </p>
                        </div>

                        <button
                            className="chat-close-button"
                            onClick={() => setIsOpen(false)}
                            aria-label="Close chat"
                            type="button"
                        >
                            <X size={20} />
                        </button>
                    </div>

                    {/* Chat body */}
                    <div className="chat-body">

                        {!chatStarted ? (
                            <>
                                <div className="welcome-message">
                                    {appearance.welcomeMessage ||
                                        'Hi! How can we help you?'}
                                </div>

                                <div className="start-chat-card">
                                    <h4 className="start-chat-title">
                                        Start a conversation
                                    </h4>

                                    <p className="start-chat-description">
                                        Please enter your details below.
                                    </p>

                                    <form
                                        onSubmit={handleStartChat}
                                        className="start-chat-form"
                                    >
                                        <input
                                            className="chat-input"
                                            type="text"
                                            placeholder="Your name"
                                            value={name}
                                            onChange={(event) =>
                                                setName(event.target.value)
                                            }
                                            required
                                            minLength={2}
                                            maxLength={80}
                                        />

                                        <input
                                            className="chat-input"
                                            type="email"
                                            placeholder="Your email"
                                            value={email}
                                            onChange={(event) =>
                                                setEmail(event.target.value)
                                            }
                                            required
                                        />

                                        {error && (
                                            <p className="chat-error">
                                                {error}
                                            </p>
                                        )}

                                        <button
                                            type="submit"
                                            disabled={loading}
                                            className="start-chat-button"
                                            style={{
                                                backgroundColor: primaryColor,
                                            }}
                                        >
                                            {loading
                                                ? 'Starting chat...'
                                                : 'Start Chat'}
                                        </button>
                                    </form>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="conversation-label">
                                    Conversation started
                                </div>

                                {loading && (
                                    <p className="loading-message">
                                        Restoring conversation...
                                    </p>
                                )}

                                <div className="messages-list">
                                    {messages.map((message) => {
                                        const isVisitor =
                                            message.senderType === 'visitor';

                                        return (
                                            <div
                                                key={message._id}
                                                className={`message-row ${
                                                    isVisitor
                                                        ? 'message-row-visitor'
                                                        : 'message-row-agent'
                                                }`}
                                            >
                                                <div
                                                    className={`message-bubble ${
                                                        isVisitor
                                                            ? 'message-bubble-visitor'
                                                            : 'message-bubble-agent'
                                                    }`}
                                                    style={
                                                        isVisitor
                                                            ? {
                                                                backgroundColor: primaryColor,
                                                            }
                                                            : {}
                                                    }
                                                >
                                                    <p className="message-content">
                                                        {message.content}
                                                    </p>

                                                    <p className="message-time">
                                                        {message.createdAt
                                                            ? new Date(
                                                                message.createdAt
                                                            ).toLocaleTimeString(
                                                                [],
                                                                {
                                                                    hour: '2-digit',
                                                                    minute: '2-digit',
                                                                }
                                                            )
                                                            : ''}
                                                    </p>
                                                </div>
                                            </div>
                                        );
                                    })}

                                    {isAgentTyping && (
                                        <div className="message-row message-row-agent">
                                            <div className="typing-indicator">
                                                <span />
                                                <span />
                                                <span />
                                            </div>
                                        </div>
                                    )}

                                    {messages.length === 0 &&
                                        !loading &&
                                        !isAgentTyping && (
                                            <p className="empty-messages">
                                                No messages yet. Send us a message!
                                            </p>
                                        )}
                                </div>

                                <div ref={messagesEndRef} />
                            </>
                        )}
                    </div>

                    {/* Message composer */}
                    {chatStarted && (
                        <div className="message-composer">

                            {error && (
                                <p className="chat-error composer-error">
                                    {error}
                                </p>
                            )}

                            <form
                                onSubmit={handleSendMessage}
                                className="message-form"
                            >
                                <input
                                    type="text"
                                    value={messageInput}
                                    onChange={(event) => {
                                        const value = event.target.value;

                                        setMessageInput(value);
                                        handleVisitorTyping(value);
                                    }}
                                    onBlur={stopVisitorTyping}
                                    placeholder="Type your message..."
                                    maxLength={5000}
                                    className="message-input"
                                />

                                <button
                                    type="submit"
                                    disabled={
                                        sending || !messageInput.trim()
                                    }
                                    aria-label="Send message"
                                    className="send-button"
                                    style={{
                                        backgroundColor: primaryColor,
                                    }}
                                >
                                    <Send size={17} />
                                </button>
                            </form>
                        </div>
                    )}
                </div>
            )}

            {/* Floating launcher */}
            <button
                onClick={() => setIsOpen((previous) => !previous)}
                aria-label={isOpen ? 'Close chat' : 'Open chat'}
                type="button"
                className="chat-launcher"
                style={{
                    backgroundColor: primaryColor,
                }}
            >
                {isOpen
                    ? <X size={25} />
                    : <MessageCircle size={25} />}
            </button>
        </div>
    );
}

export default VisitorChatWidget;
