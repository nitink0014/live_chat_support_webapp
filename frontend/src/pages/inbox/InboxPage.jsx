
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import { useSearchParams } from 'react-router-dom';

import {
    Search,
    Send,
    UserRound,
    CheckCheck,
    MessageSquare,
    RefreshCw,
    ArrowLeft,
    UserPlus,
    UserMinus,
    Inbox,
    Circle,
    Sparkles,
} from 'lucide-react';

import api from '../../services/api';
import { connectAgentSocket } from '../../services/socket';

import { useProperty } from '../../context/PropertyContext';
import { useAuth } from '../../context/AuthContext';

// ==========================================
// HELPERS
// ==========================================

const getInitials = (name) => {
    if (!name) return 'V';

    return name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join('');
};

const formatTime = (date) => {
    if (!date) return '';

    const value = new Date(date);

    if (Number.isNaN(value.getTime())) return '';

    return value.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
    });
};

const getAgentId = (agent) => {
    if (!agent) return null;

    if (typeof agent === 'string') return agent;

    return agent._id || agent.userId || null;
};

const getConversationFromResponse = (response) => {
    return (
        response?.data?.conversation ||
        response?.data?.data?.conversation ||
        response?.data?.data ||
        null
    );
};

// ==========================================
// TYPING INDICATOR
// ==========================================

const TypingIndicator = () => (
    <div className="flex items-end gap-2">
        <div className="rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <div className="flex items-center gap-1">
                <span className="h-2 w-2 animate-bounce rounded-full bg-indigo-400" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-indigo-400 [animation-delay:150ms]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-indigo-400 [animation-delay:300ms]" />
            </div>
        </div>
    </div>
);

// ==========================================
// INBOX PAGE
// ==========================================

const InboxPage = () => {
    const [searchParams, setSearchParams] = useSearchParams();

    const requestedConversationId =
        searchParams.get('conversationId');

    const {
        selectedPropertyId,
        propertiesLoading,
        role,
        permissions,
    } = useProperty();

    const { user } = useAuth();

    const currentUserId = String(
        user?._id || user?.id || ''
    );

    const isAdmin = role === 'admin';
    const isAgent = role === 'agent';

    const canManageConversations =
        permissions?.manageConversations === true;

    // ==========================================
    // REFS
    // ==========================================

    const socketRef = useRef(null);
    const selectedConversationRef = useRef(null);
    const lastHandledConversationIdRef = useRef(null);
    const conversationsRef = useRef([]);

    const typingTimeoutRef = useRef(null);
    const isTypingRef = useRef(false);
    const typingConversationRef = useRef(null);

    const visitorTypingTimeoutRef = useRef(null);

    // Prevent duplicate mark-as-read requests.
    const markingReadRef = useRef(new Set());

    // Prevent duplicate unread increments for the same message.
    const processedMessageIdsRef = useRef(new Set());

    const messagesContainerRef = useRef(null);
    const messagesEndRef = useRef(null);

    // ==========================================
    // STATES
    // ==========================================

    const [conversations, setConversations] = useState([]);
    conversationsRef.current = conversations;

    const [selectedConversation, setSelectedConversation] =
        useState(null);

    const [messages, setMessages] = useState([]);
    const [message, setMessage] = useState('');
    const [search, setSearch] = useState('');

    const [activeFilter, setActiveFilter] = useState('all');

    const [agents, setAgents] = useState([]);

    const [loading, setLoading] = useState(true);
    const [messagesLoading, setMessagesLoading] = useState(false);
    const [sending, setSending] = useState(false);

    const [assignmentLoading, setAssignmentLoading] = useState(false);
    const [assignmentError, setAssignmentError] = useState('');

    const [socketConnected, setSocketConnected] = useState(false);

    const [error, setError] = useState('');
    const [messageError, setMessageError] = useState('');

    const [isVisitorTyping, setIsVisitorTyping] = useState(false);

    const conversationId = selectedConversation?._id;

    // ==========================================
    // ROLE-BASED FILTERS
    // ==========================================

    const filters = isAdmin
        ? [
              { id: 'all', label: 'All Chats' },
              { id: 'unassigned', label: 'Unassigned' },
              { id: 'assigned', label: 'Assigned' },
          ]
        : [
              { id: 'unassigned', label: 'Unassigned' },
              { id: 'my', label: 'My Chats' },
          ];

    useEffect(() => {
        setActiveFilter(isAdmin ? 'all' : 'unassigned');
    }, [isAdmin, selectedPropertyId]);

    useEffect(() => {
        selectedConversationRef.current = selectedConversation;
    }, [selectedConversation]);

    // ==========================================
    // STOP AGENT TYPING
    // ==========================================

    const stopAgentTyping = useCallback(() => {
        if (typingTimeoutRef.current) {
            clearTimeout(typingTimeoutRef.current);
            typingTimeoutRef.current = null;
        }

        const socket = socketRef.current;
        const activeConversationId = typingConversationRef.current;

        if (
            isTypingRef.current &&
            socket?.connected &&
            activeConversationId
        ) {
            socket.emit('typing:stop', {
                conversationId: activeConversationId,
            });
        }

        isTypingRef.current = false;
        typingConversationRef.current = null;
    }, []);

    // ==========================================
    // CHECK MESSAGE ACCESS
    // ==========================================

    const canAccessMessages = useCallback(
        (conversation) => {
            if (!conversation) return false;

            if (isAdmin) return true;
            if (!isAgent) return false;

            const assignedAgentId = getAgentId(
                conversation.assignedAgent
            );

            return (
                Boolean(assignedAgentId) &&
                assignedAgentId === currentUserId
            );
        },
        [isAdmin, isAgent, currentUserId]
    );

    // ==========================================
    // MARK CONVERSATION AS READ
    // ==========================================

    const markConversationAsRead = useCallback(async (id) => {
        if (!id || markingReadRef.current.has(String(id))) {
            return;
        }

        markingReadRef.current.add(String(id));

        // Update the UI immediately.
        setConversations((previous) =>
            previous.map((conversation) =>
                String(conversation._id) === String(id)
                    ? { ...conversation, unreadCount: 0 }
                    : conversation
            )
        );

        setSelectedConversation((previous) =>
            String(previous?._id) === String(id)
                ? { ...previous, unreadCount: 0 }
                : previous
        );

        try {
            await api.patch(`/conversations/${id}/read`);
        } catch (err) {
            console.error(
                'Mark conversation as read error:',
                err
            );

            // Refresh from backend if marking as read fails.
            try {
                const response = await api.get('/conversations');

                const list =
                    response.data?.conversations ||
                    response.data?.data?.conversations ||
                    [];

                setConversations(list);

                setSelectedConversation((previous) => {
                    if (!previous) return null;

                    return (
                        list.find(
                            (item) =>
                                String(item._id) ===
                                String(previous._id)
                        ) || previous
                    );
                });
            } catch (refreshError) {
                console.error(
                    'Unable to refresh unread counts:',
                    refreshError
                );
            }
        } finally {
            markingReadRef.current.delete(String(id));
        }
    }, []);

    // ==========================================
    // UPDATE CONVERSATION IN STATE
    // ==========================================

    const applyConversationUpdate = useCallback(
        (updatedConversation) => {
            if (!updatedConversation?._id) return;

            const assignedAgentId = getAgentId(
                updatedConversation.assignedAgent
            );

            const shouldBeVisible =
                isAdmin ||
                !assignedAgentId ||
                assignedAgentId === currentUserId;

            setConversations((previous) => {
                if (!shouldBeVisible) {
                    return previous.filter(
                        (item) =>
                            String(item._id) !==
                            String(updatedConversation._id)
                    );
                }

                const exists = previous.some(
                    (item) =>
                        String(item._id) ===
                        String(updatedConversation._id)
                );

                if (!exists) {
                    return [
                        updatedConversation,
                        ...previous,
                    ];
                }

                return previous.map((item) =>
                    String(item._id) ===
                    String(updatedConversation._id)
                        ? {
                              ...item,
                              ...updatedConversation,
                          }
                        : item
                );
            });

            setSelectedConversation((previous) => {
                if (
                    String(previous?._id) !==
                    String(updatedConversation._id)
                ) {
                    return previous;
                }

                if (!shouldBeVisible) return null;

                return {
                    ...previous,
                    ...updatedConversation,
                };
            });

            if (
                !shouldBeVisible &&
                String(selectedConversationRef.current?._id) ===
                    String(updatedConversation._id)
            ) {
                setMessages([]);
                setMessage('');
                setIsVisitorTyping(false);
                setMessageError(
                    'This conversation has been assigned to another agent.'
                );

                stopAgentTyping();
            }
        },
        [isAdmin, currentUserId, stopAgentTyping]
    );

    // ==========================================
    // FETCH CONVERSATIONS
    // ==========================================

    const fetchConversations = useCallback(async () => {
        try {
            setLoading(true);
            setError('');

            const response = await api.get('/conversations');

            const list =
                response.data?.conversations ||
                response.data?.data?.conversations ||
                [];

            setConversations(list);

            setSelectedConversation((previous) => {
                if (!previous) return null;

                return (
                    list.find(
                        (item) =>
                            String(item._id) ===
                            String(previous._id)
                    ) || null
                );
            });
        } catch (err) {
            console.error('Fetch conversations error:', err);

            setError(
                err.response?.data?.message ||
                'Unable to load conversations.'
            );
        } finally {
            setLoading(false);
        }
    }, []);

    // ==========================================
    // AUTO-SELECT NOTIFICATION CONVERSATION
    // ==========================================

    useEffect(() => {
        if (!requestedConversationId) {
            lastHandledConversationIdRef.current = null;
            return;
        }

        if (loading || conversations.length === 0) return;

        if (
            lastHandledConversationIdRef.current ===
            String(requestedConversationId)
        ) {
            return;
        }

        const requestedConversation = conversations.find(
            (conversation) =>
                String(conversation._id) ===
                String(requestedConversationId)
        );

        if (!requestedConversation) return;

        lastHandledConversationIdRef.current =
            String(requestedConversationId);

        stopAgentTyping();

        setMessages([]);
        setMessage('');
        setMessageError('');
        setAssignmentError('');

        setSelectedConversation(requestedConversation);

        // Remove the notification parameter so it cannot
        // override future manual conversation selection.
        setSearchParams(
            (previousParams) => {
                const nextParams = new URLSearchParams(previousParams);
                nextParams.delete('conversationId');
                return nextParams;
            },
            { replace: true }
        );

        if (canAccessMessages(requestedConversation)) {
            markConversationAsRead(requestedConversation._id);
        }
    }, [
        loading,
        requestedConversationId,
        conversations,
        setSearchParams,
        stopAgentTyping,
        canAccessMessages,
        markConversationAsRead,
    ]);

    // ==========================================
    // FETCH ACTIVE AGENTS (ADMIN ONLY)
    // ==========================================

    const fetchAgents = useCallback(async () => {
        if (!isAdmin) {
            setAgents([]);
            return;
        }

        try {
            const response = await api.get('/agents');

            const list =
                response.data?.agents ||
                response.data?.data?.agents ||
                response.data?.data ||
                [];

            const activeAgents = list.filter(
                (agent) =>
                    agent.role === 'agent' &&
                    agent.membershipStatus === 'active' &&
                    agent.accountStatus === 'active'
            );

            setAgents(activeAgents);
        } catch (err) {
            console.error('Fetch agents error:', err);

            setAssignmentError(
                err.response?.data?.message ||
                'Unable to load agents.'
            );
        }
    }, [isAdmin]);

    // ==========================================
    // PROPERTY SELECTION
    // ==========================================

    useEffect(() => {
        if (propertiesLoading) return;

        if (!selectedPropertyId) {
            setLoading(false);
            setConversations([]);
            setAgents([]);
            setSelectedConversation(null);
            setMessages([]);

            setError(
                'Please select a property before opening Inbox.'
            );

            return;
        }

        fetchConversations();

        if (isAdmin) {
            fetchAgents();
        } else {
            setAgents([]);
        }
    }, [
        propertiesLoading,
        selectedPropertyId,
        isAdmin,
        fetchConversations,
        fetchAgents,
    ]);

    // ==========================================
    // HANDLE MESSAGE TYPING
    // ==========================================

    const handleMessageChange = (event) => {
        const value = event.target.value;

        setMessage(value);

        const socket = socketRef.current;

        if (!value.trim()) {
            stopAgentTyping();
            return;
        }

        if (
            !socket?.connected ||
            !conversationId ||
            !canAccessMessages(selectedConversation)
        ) {
            return;
        }

        if (
            typingConversationRef.current &&
            typingConversationRef.current !== conversationId
        ) {
            stopAgentTyping();
        }

        if (!isTypingRef.current) {
            socket.emit('typing:start', {
                conversationId,
            });

            isTypingRef.current = true;
            typingConversationRef.current = conversationId;
        }

        if (typingTimeoutRef.current) {
            clearTimeout(typingTimeoutRef.current);
        }

        typingTimeoutRef.current = setTimeout(() => {
            stopAgentTyping();
        }, 1000);
    };

    // ==========================================
    // RESET TYPING WHEN CONVERSATION CHANGES
    // ==========================================

    useEffect(() => {
        stopAgentTyping();

        setIsVisitorTyping(false);

        if (visitorTypingTimeoutRef.current) {
            clearTimeout(visitorTypingTimeoutRef.current);
            visitorTypingTimeoutRef.current = null;
        }

        return () => {
            stopAgentTyping();
        };
    }, [conversationId, stopAgentTyping]);

    // ==========================================
    // CONNECT SOCKET
    // ==========================================

    useEffect(() => {
        if (propertiesLoading || !selectedPropertyId) return;

        let active = true;

        try {
            const socket = connectAgentSocket(selectedPropertyId);

            socketRef.current = socket;

            const handleConnect = () => {
                if (!active) return;

                setSocketConnected(true);
                setError('');

                fetchConversations();
            };

            const handleDisconnect = () => {
                if (!active) return;

                setSocketConnected(false);
                setIsVisitorTyping(false);

                isTypingRef.current = false;
                typingConversationRef.current = null;
            };

            const handleConnectError = (err) => {
                if (!active) return;

                console.error(
                    'Socket connection error:',
                    err.message
                );

                setSocketConnected(false);
            };

            // ==========================================
            // NEW MESSAGE EVENT
            // ==========================================

            const handleNewMessage = (newMessage) => {
                if (!active || !newMessage) return;

                const incomingConversationId =
                    typeof newMessage.conversation === 'object'
                        ? newMessage.conversation?._id
                        : newMessage.conversation;

                if (!incomingConversationId) return;

                // Avoid processing the same socket message twice.
                if (
                    newMessage._id &&
                    processedMessageIdsRef.current.has(
                        String(newMessage._id)
                    )
                ) {
                    return;
                }

                if (newMessage._id) {
                    processedMessageIdsRef.current.add(
                        String(newMessage._id)
                    );

                    // Keep the duplicate-protection set bounded.
                    if (processedMessageIdsRef.current.size > 500) {
                        const firstId =
                            processedMessageIdsRef.current.values().next().value;

                        processedMessageIdsRef.current.delete(firstId);
                    }
                }

                const selected =
                    selectedConversationRef.current;

                const isSelectedConversation =
                    String(incomingConversationId) ===
                    String(selected?._id);

                const hasAccess =
                    isSelectedConversation &&
                    canAccessMessages(selected);

                if (hasAccess) {
                    setMessages((previous) => {
                        const exists = previous.some(
                            (item) =>
                                String(item._id) ===
                                String(newMessage._id)
                        );

                        return exists
                            ? previous
                            : [...previous, newMessage];
                    });

                    if (newMessage.senderType === 'visitor') {
                        setIsVisitorTyping(false);

                        if (visitorTypingTimeoutRef.current) {
                            clearTimeout(
                                visitorTypingTimeoutRef.current
                            );

                            visitorTypingTimeoutRef.current = null;
                        }

                        // A visitor message in the currently open
                        // accessible conversation should be read.
                        markConversationAsRead(
                            incomingConversationId
                        );
                    }
                }

                const isVisitorMessage =
                    newMessage.senderType === 'visitor';

                setConversations((previous) =>
                    previous.map((conversation) => {
                        if (
                            String(conversation._id) !==
                            String(incomingConversationId)
                        ) {
                            return conversation;
                        }

                        const currentUnreadCount =
                            Number(conversation.unreadCount) || 0;

                        return {
                            ...conversation,
                            lastMessage: newMessage.content,
                            lastMessageSenderType:
                                newMessage.senderType,
                            lastMessageAt:
                                newMessage.createdAt ||
                                new Date().toISOString(),

                            // Only increment when the visitor message
                            // is not in the currently open accessible chat.
                            unreadCount:
                                isVisitorMessage && !hasAccess
                                    ? currentUnreadCount + 1
                                    : currentUnreadCount,
                        };
                    })
                );

                if (hasAccess) {
                    setSelectedConversation((previous) =>
                        previous
                            ? {
                                  ...previous,
                                  lastMessage: newMessage.content,
                                  lastMessageSenderType:
                                      newMessage.senderType,
                                  lastMessageAt:
                                      newMessage.createdAt ||
                                      new Date().toISOString(),
                                  unreadCount:
                                      isVisitorMessage
                                          ? 0
                                          : previous.unreadCount,
                              }
                            : previous
                    );
                }

                const exists = conversationsRef.current.some(
                    (item) =>
                        String(item._id) ===
                        String(incomingConversationId)
                );

                if (!exists) {
                    fetchConversations();
                }
            };

            // ==========================================
            // VISITOR TYPING EVENT
            // ==========================================

            const handleTypingUpdate = (data) => {
                if (!active || !data) return;

                if (
                    String(data.conversationId) !==
                    String(selectedConversationRef.current?._id)
                ) {
                    return;
                }

                if (
                    !canAccessMessages(
                        selectedConversationRef.current
                    )
                ) {
                    return;
                }

                if (data.role !== 'visitor') return;

                setIsVisitorTyping(Boolean(data.isTyping));

                if (visitorTypingTimeoutRef.current) {
                    clearTimeout(visitorTypingTimeoutRef.current);
                    visitorTypingTimeoutRef.current = null;
                }

                if (data.isTyping) {
                    visitorTypingTimeoutRef.current = setTimeout(() => {
                        setIsVisitorTyping(false);
                        visitorTypingTimeoutRef.current = null;
                    }, 3000);
                }
            };

            // ==========================================
            // CONVERSATION UPDATE EVENT
            // ==========================================

            const handleConversationUpdated = (data) => {
                if (!active || !data?.conversationId) return;

                // This event updates preview information only.
                // Do not increment unreadCount here because
                // message:new handles unread counting.
                setConversations((previous) =>
                    previous.map((conversation) =>
                        String(conversation._id) ===
                        String(data.conversationId)
                            ? {
                                  ...conversation,
                                  ...(data.lastMessage !== undefined && {
                                      lastMessage: data.lastMessage,
                                  }),
                                  ...(data.lastMessageSenderType !== undefined && {
                                      lastMessageSenderType:
                                          data.lastMessageSenderType,
                                  }),
                                  ...(data.lastMessageAt !== undefined && {
                                      lastMessageAt: data.lastMessageAt,
                                  }),
                              }
                            : conversation
                    )
                );
            };

            // ==========================================
            // REAL-TIME ASSIGNMENT UPDATE
            // ==========================================

            const handleAssignmentUpdated = (data) => {
                if (!active || !data?.conversation) return;

                const updatedConversation = data.conversation;

                console.log(
                    'Real-time assignment update:',
                    data.action,
                    data.conversationId
                );

                const assignedAgentId = getAgentId(
                    updatedConversation.assignedAgent
                );

                const isAssignedToAnotherAgent =
                    isAgent &&
                    Boolean(assignedAgentId) &&
                    assignedAgentId !== currentUserId;

                const currentlySelected =
                    String(
                        selectedConversationRef.current?._id
                    ) === String(updatedConversation._id);

                if (
                    currentlySelected &&
                    isAssignedToAnotherAgent
                ) {
                    stopAgentTyping();

                    setSelectedConversation(null);
                    setMessages([]);
                    setMessage('');
                    setIsVisitorTyping(false);

                    setMessageError(
                        'This conversation has been assigned to another agent.'
                    );
                }

                applyConversationUpdate(updatedConversation);
            };

            // ==========================================
            // REGISTER EVENTS
            // ==========================================

            socket.on('connect', handleConnect);
            socket.on('disconnect', handleDisconnect);
            socket.on('connect_error', handleConnectError);

            socket.on('message:new', handleNewMessage);
            socket.on('typing:update', handleTypingUpdate);

            socket.on(
                'conversation:updated',
                handleConversationUpdated
            );

            socket.on(
                'conversation:assignment-updated',
                handleAssignmentUpdated
            );

            if (socket.connected) {
                handleConnect();
            }

            // ==========================================
            // CLEANUP
            // ==========================================

            return () => {
                active = false;

                socket.off('connect', handleConnect);
                socket.off('disconnect', handleDisconnect);
                socket.off('connect_error', handleConnectError);

                socket.off('message:new', handleNewMessage);
                socket.off('typing:update', handleTypingUpdate);

                socket.off(
                    'conversation:updated',
                    handleConversationUpdated
                );

                socket.off(
                    'conversation:assignment-updated',
                    handleAssignmentUpdated
                );

                if (typingTimeoutRef.current) {
                    clearTimeout(typingTimeoutRef.current);
                    typingTimeoutRef.current = null;
                }

                if (visitorTypingTimeoutRef.current) {
                    clearTimeout(
                        visitorTypingTimeoutRef.current
                    );

                    visitorTypingTimeoutRef.current = null;
                }

                isTypingRef.current = false;
                typingConversationRef.current = null;

                if (socketRef.current === socket) {
                    socketRef.current = null;
                }

                setSocketConnected(false);
                setIsVisitorTyping(false);
            };
        } catch (err) {
            console.error('Socket initialization error:', err);

            setError(
                err.message ||
                'Unable to connect to chat server.'
            );

            return () => {
                active = false;
            };
        }
    }, [
        propertiesLoading,
        selectedPropertyId,
        fetchConversations,
        applyConversationUpdate,
        canAccessMessages,
        isAgent,
        currentUserId,
        stopAgentTyping,
        markConversationAsRead,
    ]);

    // ==========================================
    // ASSIGN CONVERSATION
    // ==========================================

    const assignConversation = async (agentId) => {
        if (
            !conversationId ||
            !agentId ||
            assignmentLoading
        ) {
            return;
        }

        if (!canManageConversations) {
            setAssignmentError(
                'You do not have permission to assign conversations.'
            );
            return;
        }

        try {
            setAssignmentLoading(true);
            setAssignmentError('');

            const response = await api.patch(
                `/conversations/${conversationId}/assign`,
                { agentId }
            );

            const updatedConversation =
                getConversationFromResponse(response);

            if (updatedConversation) {
                applyConversationUpdate(updatedConversation);
            }

            await fetchConversations();
        } catch (err) {
            console.error('Assign conversation error:', err);

            setAssignmentError(
                err.response?.data?.message ||
                'Unable to assign this conversation.'
            );

            await fetchConversations();
        } finally {
            setAssignmentLoading(false);
        }
    };

    // ==========================================
    // ACCEPT CHAT
    // ==========================================

    const acceptChat = async () => {
        if (
            !isAgent ||
            !currentUserId ||
            !selectedConversation
        ) {
            return;
        }

        if (selectedConversation.assignedAgent) {
            setAssignmentError(
                'This conversation has already been assigned.'
            );
            return;
        }

        await assignConversation(currentUserId);
    };

    // ==========================================
    // UNASSIGN CONVERSATION
    // ==========================================

    const unassignConversation = async () => {
        if (!conversationId || assignmentLoading) return;

        if (!canManageConversations) {
            setAssignmentError(
                'You do not have permission to unassign conversations.'
            );
            return;
        }

        try {
            setAssignmentLoading(true);
            setAssignmentError('');

            const response = await api.patch(
                `/conversations/${conversationId}/unassign`
            );

            const updatedConversation =
                getConversationFromResponse(response);

            if (updatedConversation) {
                applyConversationUpdate(updatedConversation);
            }

            await fetchConversations();
        } catch (err) {
            console.error('Unassign conversation error:', err);

            setAssignmentError(
                err.response?.data?.message ||
                'Unable to unassign this conversation.'
            );

            await fetchConversations();
        } finally {
            setAssignmentLoading(false);
        }
    };

    // ==========================================
    // FETCH MESSAGE HISTORY
    // ==========================================

    useEffect(() => {
        if (!conversationId) {
            setMessages([]);
            setMessagesLoading(false);
            return;
        }

        const canViewMessages =
            canAccessMessages(selectedConversation);

        if (!canViewMessages) {
            setMessages([]);
            setMessagesLoading(false);
            setMessageError('');
            return;
        }

        let cancelled = false;

        const fetchMessages = async () => {
            try {
                setMessagesLoading(true);
                setMessageError('');
                setMessages([]);

                const response = await api.get(
                    `/conversations/${conversationId}/messages`
                );

                const messageList =
                    response.data?.messages ||
                    response.data?.data?.messages ||
                    [];

                if (!cancelled) {
                    setMessages(messageList);

                    // Mark read after the history has loaded.
                    markConversationAsRead(conversationId);
                }
            } catch (err) {
                console.error('Fetch messages error:', err);

                if (!cancelled) {
                    setMessages([]);

                    setMessageError(
                        err.response?.data?.message ||
                        'Unable to load messages.'
                    );
                }
            } finally {
                if (!cancelled) {
                    setMessagesLoading(false);
                }
            }
        };

        fetchMessages();

        return () => {
            cancelled = true;
        };
    }, [
        conversationId,
        selectedConversation?.assignedAgent,
        canAccessMessages,
        markConversationAsRead,
    ]);

    // ==========================================
    // AUTO-SCROLL TO LATEST MESSAGE / TYPING
    // ==========================================

    useEffect(() => {
        const container = messagesContainerRef.current;

        if (!container) return;

        container.scrollTo({
            top: container.scrollHeight,
            behavior: 'smooth',
        });
    }, [
        messages,
        isVisitorTyping,
        messagesLoading,
        conversationId,
    ]);

    // ==========================================
    // JOIN SELECTED CONVERSATION
    // ==========================================

    useEffect(() => {
        const socket = socketRef.current;

        if (
            !socket ||
            !socketConnected ||
            !conversationId
        ) {
            return;
        }

        const canViewMessages =
            canAccessMessages(selectedConversation);

        if (!canViewMessages) {
            setMessages([]);
            return;
        }

        socket.emit(
            'conversation:join',
            { conversationId },
            (response) => {
                if (!response?.success) {
                    setMessages([]);

                    setMessageError(
                        response?.message ||
                        'Unable to access this conversation.'
                    );

                    return;
                }

                setMessageError('');
            }
        );
    }, [
        conversationId,
        socketConnected,
        selectedConversation?.assignedAgent,
        canAccessMessages,
    ]);

    // ==========================================
    // FILTER AND SEARCH
    // ==========================================

    const filteredConversations = useMemo(() => {
        return conversations.filter((conversation) => {
            const visitor = conversation.visitor || {};

            const matchesSearch = [
                visitor.name,
                visitor.email,
                conversation.lastMessage,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(search.toLowerCase());

            const assignedAgentId = getAgentId(
                conversation.assignedAgent
            );

            let matchesFilter = false;

            if (isAdmin) {
                matchesFilter =
                    activeFilter === 'all' ||
                    (activeFilter === 'unassigned' &&
                        !assignedAgentId) ||
                    (activeFilter === 'assigned' &&
                        Boolean(assignedAgentId));
            } else {
                matchesFilter =
                    (activeFilter === 'unassigned' &&
                        !assignedAgentId) ||
                    (activeFilter === 'my' &&
                        assignedAgentId === currentUserId);
            }

            return (
                matchesSearch &&
                matchesFilter &&
                conversation.status !== 'closed'
            );
        });
    }, [
        conversations,
        search,
        activeFilter,
        isAdmin,
        currentUserId,
    ]);

    // ==========================================
    // SEND MESSAGE
    // ==========================================

    const sendMessage = async () => {
        const content = message.trim();

        if (!content || !conversationId || sending) return;

        if (!canAccessMessages(selectedConversation)) {
            setMessageError(
                'You no longer have access to this conversation.'
            );
            setMessages([]);
            return;
        }

        const assignedAgentId = getAgentId(
            selectedConversation.assignedAgent
        );

        if (
            isAgent &&
            assignedAgentId !== currentUserId
        ) {
            setMessageError(
                'Accept this conversation before sending a reply.'
            );
            return;
        }

        const socket = socketRef.current;

        if (!socket?.connected) {
            setMessageError(
                'Chat server is disconnected. Please wait for reconnection.'
            );
            return;
        }

        try {
            stopAgentTyping();

            setSending(true);
            setMessageError('');

            socket.emit(
                'message:send',
                {
                    conversationId,
                    content,
                },
                (response) => {
                    if (!response?.success) {
                        setMessageError(
                            response?.message ||
                            'Unable to send message.'
                        );

                        setSending(false);
                        return;
                    }

                    const savedMessage = response.data;

                    if (savedMessage) {
                        setMessages((previous) => {
                            const exists = previous.some(
                                (item) =>
                                    String(item._id) ===
                                    String(savedMessage._id)
                            );

                            return exists
                                ? previous
                                : [...previous, savedMessage];
                        });
                    }

                    setMessage('');

                    setConversations((previous) =>
                        previous.map((conversation) =>
                            String(conversation._id) ===
                            String(conversationId)
                                ? {
                                      ...conversation,
                                      lastMessage: content,
                                      lastMessageSenderType: 'agent',
                                      lastMessageAt:
                                          savedMessage?.createdAt ||
                                          new Date().toISOString(),
                                  }
                                : conversation
                        )
                    );

                    setSelectedConversation((previous) =>
                        String(previous?._id) ===
                        String(conversationId)
                            ? {
                                  ...previous,
                                  lastMessage: content,
                                  lastMessageSenderType: 'agent',
                                  lastMessageAt:
                                      savedMessage?.createdAt ||
                                      new Date().toISOString(),
                              }
                            : previous
                    );

                    setSending(false);
                }
            );
        } catch (err) {
            console.error('Send message error:', err);

            setMessageError(
                'Unable to send message. Please try again.'
            );

            setSending(false);
        }
    };

    // ==========================================
    // SELECT CONVERSATION
    // ==========================================

    const selectConversation = (conversation) => {
        stopAgentTyping();

        setMessages([]);
        setMessage('');
        setAssignmentError('');
        setMessageError('');

        setSelectedConversation(conversation);

        // Clear any old notification conversation ID.
        setSearchParams(
            (previousParams) => {
                const nextParams = new URLSearchParams(previousParams);
                nextParams.delete('conversationId');
                return nextParams;
            },
            { replace: true }
        );

        if (canAccessMessages(conversation)) {
            markConversationAsRead(conversation._id);
        }
    };

    // ==========================================
    // DERIVED DATA
    // ==========================================

    const visitor = selectedConversation?.visitor || {};

    const onlineCount = conversations.filter(
        (conversation) => conversation.visitor?.isOnline
    ).length;

    const selectedAgentId = getAgentId(
        selectedConversation?.assignedAgent
    );

    const isAssignedToMe =
        selectedAgentId === currentUserId;

    const canReply =
        isAdmin || (isAgent && isAssignedToMe);

    // ==========================================
    // PROPERTY / PERMISSION STATES
    // ==========================================

    if (!propertiesLoading && !selectedPropertyId) {
        return (
            <div className="flex min-h-[400px] items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
                <div className="text-center">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500">
                        <Inbox size={30} />
                    </div>

                    <h2 className="mt-4 text-lg font-semibold text-slate-800">
                        Select a property
                    </h2>

                    <p className="mt-2 text-sm text-slate-500">
                        Please select a property before opening Inbox.
                    </p>
                </div>
            </div>
        );
    }

    if (!canManageConversations && !propertiesLoading) {
        return (
            <div className="flex min-h-[400px] items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
                <div className="text-center">
                    <MessageSquare
                        size={36}
                        className="mx-auto text-slate-300"
                    />

                    <p className="mt-4 text-sm font-medium text-slate-600">
                        You do not have permission to view conversations.
                    </p>
                </div>
            </div>
        );
    }

    // ==========================================
    // MAIN UI
    // ==========================================

    return (
        <div className="flex h-[calc(100vh-130px)] min-h-[600px] min-h-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_8px_35px_rgba(15,23,42,0.06)]">

            {/* LEFT SIDEBAR */}

            <aside
                className={`w-full min-h-0 flex-col border-r border-slate-100 bg-white md:flex md:w-[340px] lg:w-[370px] ${
                    selectedConversation ? 'hidden' : 'flex'
                }`}
            >
                <div className="shrink-0 border-b border-slate-100 px-5 pb-4 pt-5">
                    <div className="flex items-center justify-between">
                        <div>
                            <div className="flex items-center gap-2">
                                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-200">
                                    <Inbox size={18} />
                                </div>

                                <h1 className="text-xl font-bold tracking-tight text-slate-900">
                                    Inbox
                                </h1>
                            </div>

                            <p className="mt-2 text-xs text-slate-400">
                                Manage your customer conversations
                            </p>
                        </div>

                        <div className="flex items-center gap-2">
                            <div
                                title={
                                    socketConnected
                                        ? 'Connected'
                                        : 'Disconnected'
                                }
                                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[10px] font-semibold ${
                                    socketConnected
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : 'bg-red-50 text-red-600'
                                }`}
                            >
                                <Circle
                                    size={7}
                                    fill="currentColor"
                                />

                                {socketConnected ? 'Live' : 'Offline'}
                            </div>

                            <button
                                onClick={() => {
                                    fetchConversations();

                                    if (isAdmin) {
                                        fetchAgents();
                                    }
                                }}
                                disabled={loading}
                                title="Refresh conversations"
                                className="rounded-xl border border-slate-200 p-2 text-slate-500 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-50"
                            >
                                <RefreshCw
                                    size={16}
                                    className={loading ? 'animate-spin' : ''}
                                />
                            </button>
                        </div>
                    </div>

                    <div className="mt-5 flex gap-1 rounded-xl bg-slate-100/80 p-1">
                        {filters.map((filter) => (
                            <button
                                key={filter.id}
                                onClick={() => setActiveFilter(filter.id)}
                                className={`flex-1 rounded-lg px-2 py-2 text-xs font-semibold transition-all ${
                                    activeFilter === filter.id
                                        ? 'bg-white text-indigo-700 shadow-sm'
                                        : 'text-slate-500 hover:text-slate-800'
                                }`}
                            >
                                {filter.label}
                            </button>
                        ))}
                    </div>

                    <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 transition focus-within:border-indigo-300 focus-within:bg-white focus-within:ring-4 focus-within:ring-indigo-50">
                        <Search
                            size={17}
                            className="shrink-0 text-slate-400"
                        />

                        <input
                            value={search}
                            onChange={(event) =>
                                setSearch(event.target.value)
                            }
                            placeholder="Search conversations..."
                            className="w-full bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
                        />

                        {search && (
                            <button
                                onClick={() => setSearch('')}
                                className="text-xs text-slate-400 hover:text-slate-700"
                            >
                                Clear
                            </button>
                        )}
                    </div>

                    <div className="mt-4 flex items-center justify-between">
                        <p className="text-xs font-medium text-slate-500">
                            {filteredConversations.length} conversations
                        </p>

                        <div className="flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-emerald-500" />

                            <span className="text-xs text-slate-500">
                                {onlineCount} online
                            </span>
                        </div>
                    </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto">
                    {loading ? (
                        <div className="space-y-3 p-5">
                            {[1, 2, 3, 4].map((item) => (
                                <div
                                    key={item}
                                    className="flex animate-pulse gap-3"
                                >
                                    <div className="h-11 w-11 rounded-full bg-slate-100" />

                                    <div className="flex-1 space-y-2 pt-1">
                                        <div className="h-3 w-1/2 rounded bg-slate-100" />
                                        <div className="h-3 w-4/5 rounded bg-slate-100" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : error ? (
                        <div className="p-6 text-center">
                            <p className="text-sm text-red-500">
                                {error}
                            </p>

                            <button
                                onClick={fetchConversations}
                                className="mt-3 rounded-lg bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-100"
                            >
                                Try again
                            </button>
                        </div>
                    ) : filteredConversations.length === 0 ? (
                        <div className="px-6 py-14 text-center">
                            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                                <MessageSquare size={25} />
                            </div>

                            <p className="mt-4 text-sm font-semibold text-slate-700">
                                No conversations found
                            </p>

                            <p className="mt-1 text-xs leading-5 text-slate-400">
                                New visitor conversations will appear here.
                            </p>
                        </div>
                    ) : (
                        filteredConversations.map((conversation) => {
                            const currentVisitor =
                                conversation.visitor || {};

                            const isSelected =
                                String(selectedConversation?._id) ===
                                String(conversation._id);

                            const assignedAgentName =
                                conversation.assignedAgent?.name;

                            const unreadCount =
                                Number(conversation.unreadCount) || 0;

                            return (
                                <button
                                    key={conversation._id}
                                    onClick={() =>
                                        selectConversation(conversation)
                                    }
                                    className={`group relative flex w-full items-start gap-3 border-b border-slate-100/80 px-5 py-4 text-left transition-all ${
                                        isSelected
                                            ? 'bg-indigo-50/70'
                                            : 'hover:bg-slate-50/80'
                                    }`}
                                >
                                    {isSelected && (
                                        <span className="absolute bottom-3 left-0 top-3 w-[3px] rounded-r-full bg-indigo-600" />
                                    )}

                                    <div className="relative shrink-0">
                                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-indigo-100 to-violet-100 text-sm font-bold text-indigo-700">
                                            {getInitials(currentVisitor.name)}
                                        </div>

                                        <span
                                            className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white ${
                                                currentVisitor.isOnline
                                                    ? 'bg-emerald-500'
                                                    : 'bg-slate-300'
                                            }`}
                                        />
                                    </div>

                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="truncate text-sm font-semibold text-slate-800">
                                                {currentVisitor.name ||
                                                    'Anonymous visitor'}
                                            </p>

                                            <div className="flex shrink-0 items-center gap-2">
                                                <span className="text-[10px] text-slate-400">
                                                    {formatTime(
                                                        conversation.lastMessageAt
                                                    )}
                                                </span>

                                                {unreadCount > 0 && (
                                                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1.5 text-[10px] font-bold text-white">
                                                        {unreadCount > 99
                                                            ? '99+'
                                                            : unreadCount}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <p
                                            className={`mt-1 truncate text-xs leading-5 ${
                                                unreadCount > 0
                                                    ? 'font-semibold text-slate-700'
                                                    : 'text-slate-500'
                                            }`}
                                        >
                                            {conversation.lastMessage ||
                                                'No messages yet'}
                                        </p>

                                        <div className="mt-2 flex items-center justify-between gap-2">
                                            <span
                                                className={`inline-flex max-w-[170px] items-center gap-1.5 truncate rounded-md px-2 py-1 text-[10px] font-medium ${
                                                    conversation.assignedAgent
                                                        ? 'bg-indigo-50 text-indigo-600'
                                                        : 'bg-amber-50 text-amber-700'
                                                }`}
                                            >
                                                <span
                                                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                                        conversation.assignedAgent
                                                            ? 'bg-indigo-500'
                                                            : 'bg-amber-500'
                                                    }`}
                                                />

                                                {conversation.assignedAgent
                                                    ? assignedAgentName ||
                                                      'Assigned'
                                                    : 'Unassigned'}
                                            </span>

                                            {currentVisitor.isOnline && (
                                                <span className="text-[10px] font-medium text-emerald-600">
                                                    Online
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </button>
                            );
                        })
                    )}
                </div>
            </aside>

            {/* RIGHT CHAT PANEL */}

            <section
                className={`min-h-0 min-w-0 flex-1 flex-col bg-slate-50/50 ${
                    selectedConversation
                        ? 'flex'
                        : 'hidden md:flex'
                }`}
            >
                {!selectedConversation ? (
                    <div className="flex flex-1 items-center justify-center p-8">
                        <div className="max-w-sm text-center">
                            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-indigo-100 to-violet-100 text-indigo-600">
                                <MessageSquare size={34} />
                            </div>

                            <h2 className="mt-5 text-lg font-bold text-slate-800">
                                Your inbox is ready
                            </h2>

                            <p className="mt-2 text-sm leading-6 text-slate-500">
                                Select a conversation from the sidebar to view messages and respond to your visitors.
                            </p>

                            <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-medium text-slate-500 shadow-sm">
                                <Sparkles
                                    size={14}
                                    className="text-indigo-500"
                                />
                                Real-time conversations
                            </div>
                        </div>
                    </div>
                ) : (
                    <>
                        {/* CHAT HEADER */}

                        <header className="z-10 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 py-4 sm:px-6">
                            <div className="flex min-w-0 items-center gap-3">
                                <button
                                    onClick={() => {
                                        setSelectedConversation(null);
                                        setMessages([]);
                                        setMessage('');
                                    }}
                                    className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 md:hidden"
                                >
                                    <ArrowLeft size={19} />
                                </button>

                                <div className="relative shrink-0">
                                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-indigo-100 to-violet-100 text-sm font-bold text-indigo-700">
                                        {getInitials(visitor.name)}
                                    </div>

                                    <span
                                        className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white ${
                                            visitor.isOnline
                                                ? 'bg-emerald-500'
                                                : 'bg-slate-300'
                                        }`}
                                    />
                                </div>

                                <div className="min-w-0">
                                    <h2 className="truncate text-sm font-bold text-slate-900">
                                        {visitor.name ||
                                            'Anonymous visitor'}
                                    </h2>

                                    <div className="mt-1 flex items-center gap-1.5">
                                        <span
                                            className={`h-1.5 w-1.5 rounded-full ${
                                                visitor.isOnline
                                                    ? 'bg-emerald-500'
                                                    : 'bg-slate-300'
                                            }`}
                                        />

                                        <p className="truncate text-xs text-slate-500">
                                            {isVisitorTyping
                                                ? 'Typing a message...'
                                                : visitor.isOnline
                                                  ? 'Online now'
                                                  : visitor.email ||
                                                    'Offline'}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* ASSIGNMENT CONTROLS */}

                            <div className="flex flex-wrap items-center gap-2">
                                {isAgent &&
                                    !selectedConversation.assignedAgent && (
                                        <button
                                            onClick={acceptChat}
                                            disabled={assignmentLoading}
                                            className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            {assignmentLoading ? (
                                                <RefreshCw
                                                    size={15}
                                                    className="animate-spin"
                                                />
                                            ) : (
                                                <UserPlus size={15} />
                                            )}

                                            Accept Chat
                                        </button>
                                    )}

                                {isAdmin && (
                                    <div className="flex items-center gap-2">
                                        <div className="relative">
                                            <select
                                                value={selectedAgentId || ''}
                                                onChange={(event) => {
                                                    if (event.target.value) {
                                                        assignConversation(
                                                            event.target.value
                                                        );
                                                    }
                                                }}
                                                disabled={
                                                    assignmentLoading ||
                                                    agents.length === 0
                                                }
                                                className="max-w-48 appearance-none rounded-xl border border-slate-200 bg-white py-2.5 pl-3 pr-8 text-xs font-medium text-slate-700 outline-none transition hover:border-indigo-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50 disabled:opacity-50"
                                            >
                                                <option value="">
                                                    {agents.length === 0
                                                        ? 'No active agents'
                                                        : 'Assign to agent'}
                                                </option>

                                                {agents.map((agent) => (
                                                    <option
                                                        key={agent.userId}
                                                        value={agent.userId}
                                                    >
                                                        {agent.name}
                                                        {selectedAgentId ===
                                                        agent.userId
                                                            ? ' (Assigned)'
                                                            : ''}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        {assignmentLoading && (
                                            <RefreshCw
                                                size={15}
                                                className="animate-spin text-indigo-600"
                                            />
                                        )}
                                    </div>
                                )}

                                {(isAdmin ||
                                    (isAgent && isAssignedToMe)) &&
                                    selectedConversation.assignedAgent && (
                                        <button
                                            onClick={unassignConversation}
                                            disabled={assignmentLoading}
                                            title="Unassign conversation"
                                            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                        >
                                            <UserMinus size={15} />
                                            Unassign
                                        </button>
                                    )}

                                <button
                                    title="Visitor information"
                                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-500 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-600"
                                >
                                    <UserRound size={17} />
                                </button>
                            </div>
                        </header>

                        {/* ASSIGNMENT STATUS */}

                        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-white px-5 py-2.5">
                            <div className="flex items-center gap-2">
                                <span
                                    className={`h-2 w-2 rounded-full ${
                                        selectedConversation.assignedAgent
                                            ? 'bg-indigo-500'
                                            : 'bg-amber-500'
                                    }`}
                                />

                                <p className="text-xs text-slate-500">
                                    {selectedConversation.assignedAgent
                                        ? `Assigned to ${
                                              selectedConversation.assignedAgent
                                                  .name || 'Agent'
                                          }`
                                        : 'Waiting for an agent to accept this conversation'}
                                </p>
                            </div>

                            {assignmentError && (
                                <p className="text-xs font-medium text-red-500">
                                    {assignmentError}
                                </p>
                            )}
                        </div>

                        {/* MESSAGES AREA */}

                        <div
                            ref={messagesContainerRef}
                            className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto bg-[#f8f9fc] p-4 sm:p-6"
                        >
                            <div className="flex shrink-0 justify-center">
                                <span className="rounded-full border border-slate-200/80 bg-white px-4 py-1.5 text-[10px] font-medium tracking-wide text-slate-400 shadow-sm">
                                    CONVERSATION HISTORY
                                </span>
                            </div>

                            {!canAccessMessages(selectedConversation) ? (
                                <div className="shrink-0 py-12 text-center">
                                    <MessageSquare
                                        size={28}
                                        className="mx-auto text-slate-300"
                                    />

                                    <p className="mt-3 text-sm font-medium text-slate-600">
                                        {selectedConversation.assignedAgent
                                            ? 'This conversation belongs to another agent.'
                                            : 'Accept this conversation to view its messages.'}
                                    </p>
                                </div>
                            ) : messagesLoading ? (
                                <div className="shrink-0 space-y-4">
                                    <div className="flex animate-pulse justify-start">
                                        <div className="h-16 w-48 rounded-2xl bg-slate-200/70" />
                                    </div>

                                    <div className="flex animate-pulse justify-end">
                                        <div className="h-16 w-56 rounded-2xl bg-indigo-100" />
                                    </div>
                                </div>
                            ) : messageError && messages.length === 0 ? (
                                <p className="shrink-0 py-8 text-center text-sm text-red-500">
                                    {messageError}
                                </p>
                            ) : messages.length === 0 ? (
                                <div className="shrink-0 py-12 text-center">
                                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-slate-300 shadow-sm">
                                        <MessageSquare size={25} />
                                    </div>

                                    <p className="mt-3 text-sm font-medium text-slate-600">
                                        No messages yet
                                    </p>

                                    <p className="mt-1 text-xs text-slate-400">
                                        Start the conversation with your visitor.
                                    </p>
                                </div>
                            ) : (
                                messages.map((item) => {
                                    const isAgentMessage =
                                        item.senderType === 'agent';

                                    return (
                                        <div
                                            key={item._id || item.id}
                                            className={`flex shrink-0 ${
                                                isAgentMessage
                                                    ? 'justify-end'
                                                    : 'justify-start'
                                            }`}
                                        >
                                            <div className="flex max-w-[88%] flex-col sm:max-w-[75%]">
                                                <div
                                                    className={`rounded-2xl px-4 py-3 text-sm leading-6 shadow-sm ${
                                                        isAgentMessage
                                                            ? 'rounded-br-md bg-indigo-600 text-white shadow-indigo-100'
                                                            : 'rounded-bl-md border border-slate-200/80 bg-white text-slate-700'
                                                    }`}
                                                >
                                                    <p className="whitespace-pre-wrap break-words">
                                                        {item.content}
                                                    </p>
                                                </div>

                                                <div
                                                    className={`mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-400 ${
                                                        isAgentMessage
                                                            ? 'justify-end'
                                                            : 'justify-start'
                                                    }`}
                                                >
                                                    {formatTime(
                                                        item.createdAt
                                                    )}

                                                    {isAgentMessage && (
                                                        <CheckCheck
                                                            size={13}
                                                            className="text-indigo-500"
                                                        />
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            )}

                            {isVisitorTyping &&
                                canAccessMessages(selectedConversation) && (
                                    <div className="shrink-0">
                                        <TypingIndicator />
                                    </div>
                                )}

                            <div
                                ref={messagesEndRef}
                                className="h-px shrink-0"
                            />
                        </div>

                        {/* MESSAGE COMPOSER */}

                        <div className="shrink-0 border-t border-slate-200/80 bg-white p-4 sm:p-5">
                            {messageError &&
                                messages.length > 0 && (
                                    <p className="mb-2 text-xs font-medium text-red-500">
                                        {messageError}
                                    </p>
                                )}

                            {selectedConversation.status === 'closed' ? (
                                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                                    <p className="text-sm font-medium text-slate-500">
                                        This conversation is closed.
                                    </p>
                                </div>
                            ) : !canReply ? (
                                <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-4 text-center">
                                    <p className="text-sm font-medium text-amber-800">
                                        {selectedConversation.assignedAgent
                                            ? 'This conversation belongs to another agent.'
                                            : 'Accept this conversation to start replying.'}
                                    </p>

                                    {isAgent &&
                                        !selectedConversation.assignedAgent && (
                                            <button
                                                onClick={acceptChat}
                                                disabled={assignmentLoading}
                                                className="mt-3 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                                            >
                                                <UserPlus size={14} />
                                                Accept Chat
                                            </button>
                                        )}
                                </div>
                            ) : (
                                <>
                                    <div className="rounded-2xl border border-slate-200 bg-white p-3 transition focus-within:border-indigo-300 focus-within:ring-4 focus-within:ring-indigo-50">
                                        <textarea
                                            value={message}
                                            onChange={handleMessageChange}
                                            onBlur={stopAgentTyping}
                                            onKeyDown={(event) => {
                                                if (
                                                    event.key === 'Enter' &&
                                                    !event.shiftKey
                                                ) {
                                                    event.preventDefault();
                                                    sendMessage();
                                                }
                                            }}
                                            placeholder="Write your message..."
                                            rows={2}
                                            className="max-h-32 min-h-[55px] w-full resize-none bg-transparent px-1 py-1 text-sm leading-6 text-slate-700 outline-none placeholder:text-slate-400"
                                        />

                                        <div className="mt-2 flex items-center justify-end border-t border-slate-100 pt-2">
                                            <button
                                                onClick={sendMessage}
                                                disabled={
                                                    !message.trim() ||
                                                    sending ||
                                                    !socketConnected
                                                }
                                                className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                                            >
                                                {sending
                                                    ? 'Sending...'
                                                    : 'Send message'}

                                                <Send size={14} />
                                            </button>
                                        </div>
                                    </div>

                                    <div className="mt-2 flex items-center justify-between px-1">
                                        <p className="text-[10px] text-slate-400">
                                            Enter to send · Shift + Enter for a new line
                                        </p>

                                        {!socketConnected && (
                                            <p className="text-[10px] font-medium text-amber-600">
                                                Reconnecting...
                                            </p>
                                        )}
                                    </div>
                                </>
                            )}
                        </div>
                    </>
                )}
            </section>
        </div>
    );
};

export default InboxPage;
