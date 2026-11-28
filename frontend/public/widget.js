(function () {
    'use strict';

    // Prevent the same widget script from initializing twice.
    if (window.__CHAT_SUPPORT_WIDGET_INITIALIZED__) return;
    window.__CHAT_SUPPORT_WIDGET_INITIALIZED__ = true;

    const installationScript = document.currentScript;

    if (!installationScript) {
        console.error('Chat Support: Installation script not found.');
        return;
    }

    const publicKey = installationScript.dataset.widgetKey;
    const apiUrl = (
        installationScript.dataset.apiUrl || ''
    ).replace(/\/+$/, '');

    const socketUrl = (
        installationScript.dataset.socketUrl || ''
    ).replace(/\/+$/, '');

    if (!publicKey || !apiUrl || !socketUrl) {
        console.error('Chat Support: Widget configuration is incomplete.');
        return;
    }

    // --------------------------------------------------
    // LOAD WIDGET CSS
    // --------------------------------------------------

    function loadWidgetCSS() {
        const cssUrl = new URL(installationScript.src);

        cssUrl.pathname = cssUrl.pathname.replace(
            /widget\.js$/,
            'widget.css'
        );

        const existing = document.querySelector(
            'link[data-chat-support-css]'
        );

        if (existing) return;

        const link = document.createElement('link');

        link.rel = 'stylesheet';
        link.href = cssUrl.href;
        link.dataset.chatSupportCss = 'true';

        document.head.appendChild(link);
    }

    // --------------------------------------------------
    // LOAD SOCKET.IO CLIENT
    // --------------------------------------------------

    function loadSocketClient() {
        if (window.io) {
            return Promise.resolve(window.io);
        }

        if (window.__CHAT_SUPPORT_SOCKET_SCRIPT__) {
            return window.__CHAT_SUPPORT_SOCKET_SCRIPT__;
        }

        window.__CHAT_SUPPORT_SOCKET_SCRIPT__ = new Promise(
            (resolve, reject) => {
                const script = document.createElement('script');

                const clientUrl = new URL(
                    '/socket.io/socket.io.js',
                    socketUrl
                );

                script.src = clientUrl.href;
                script.async = true;

                script.onload = () => {
                    if (window.io) {
                        resolve(window.io);
                    } else {
                        reject(
                            new Error('Socket.IO client failed to initialize.')
                        );
                    }
                };

                script.onerror = () => {
                    reject(
                        new Error('Unable to load Socket.IO client.')
                    );
                };

                document.head.appendChild(script);
            }
        );

        return window.__CHAT_SUPPORT_SOCKET_SCRIPT__;
    }

    // --------------------------------------------------
    // STORAGE
    // --------------------------------------------------

    function getStorageKeys() {
        return {
            visitor: `chat_support_visitor_${publicKey}`,
            browser: `chat_support_browser_${publicKey}`,
            name: `chat_support_name_${publicKey}`,
            email: `chat_support_email_${publicKey}`,
            conversation: `chat_support_conversation_${publicKey}`,
            messages: `chat_support_messages_${publicKey}`,
        };
    }

    const storageKeys = getStorageKeys();

    function getStoredValue(key) {
        try {
            return localStorage.getItem(key);
        } catch (error) {
            console.warn('Chat Support: Storage unavailable.', error);
            return null;
        }
    }

    function setStoredValue(key, value) {
        try {
            localStorage.setItem(key, value);
        } catch (error) {
            console.warn('Chat Support: Unable to save storage value.', error);
        }
    }

    function getVisitorIdentity() {
        let visitorId = getStoredValue(storageKeys.visitor);
        let browserId = getStoredValue(storageKeys.browser);

        if (!visitorId) {
            visitorId = createId();
            setStoredValue(storageKeys.visitor, visitorId);
        }

        if (!browserId) {
            browserId = createId();
            setStoredValue(storageKeys.browser, browserId);
        }

        return { visitorId, browserId };
    }

    function createId() {
        if (window.crypto?.randomUUID) {
            return window.crypto.randomUUID();
        }

        return (
            'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'
        ).replace(/[xy]/g, (character) => {
            const random = Math.random() * 16 | 0;

            const value =
                character === 'x'
                    ? random
                    : (random & 0x3 | 0x8);

            return value.toString(16);
        });
    }

    // --------------------------------------------------
    // DEVICE INFORMATION
    // --------------------------------------------------

    function getDeviceType() {
        const userAgent = navigator.userAgent;

        if (/tablet|ipad/i.test(userAgent)) {
            return 'tablet';
        }

        if (/mobile|android|iphone/i.test(userAgent)) {
            return 'mobile';
        }

        return 'desktop';
    }

    // --------------------------------------------------
    // API HELPER
    // --------------------------------------------------

    async function apiRequest(path, options = {}) {
        const response = await fetch(`${apiUrl}${path}`, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                ...(options.headers || {}),
            },
        });

        let data;

        try {
            data = await response.json();
        } catch {
            throw new Error('Invalid response from chat server.');
        }

        if (!response.ok || !data.success) {
            throw new Error(
                data.message || 'Something went wrong.'
            );
        }

        return data;
    }

    // --------------------------------------------------
    // TRACK VISITOR
    // --------------------------------------------------

    async function trackVisitor() {
        const { visitorId, browserId } = getVisitorIdentity();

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

        return apiRequest('/visitors/track', {
            method: 'POST',
            body: JSON.stringify(visitorData),
        });
    }

    // --------------------------------------------------
    // IDENTIFY VISITOR
    // --------------------------------------------------

    async function identifyVisitor(name, email) {
        const { visitorId } = getVisitorIdentity();

        return apiRequest('/visitors/identify', {
            method: 'POST',
            body: JSON.stringify({
                publicKey,
                visitorId,
                name,
                email,
            }),
        });
    }

    // --------------------------------------------------
    // CREATE OR RESTORE CONVERSATION
    // --------------------------------------------------

    async function createOrGetConversation() {
        const { visitorId } = getVisitorIdentity();

        const data = await apiRequest('/conversations', {
            method: 'POST',
            body: JSON.stringify({
                publicKey,
                visitorId,
            }),
        });

        if (!data.conversation?._id) {
            throw new Error('Unable to create conversation.');
        }

        return data.conversation;
    }

    // --------------------------------------------------
    // INITIALIZE WIDGET
    // --------------------------------------------------

    async function initializeWidget() {
        try {
            loadWidgetCSS();

            const response = await apiRequest(
                `/widgets/public/${encodeURIComponent(publicKey)}`
            );

            const widget = response.widget;

            if (!widget?.publicKey) {
                throw new Error('Invalid widget configuration.');
            }

            createWidgetUI(widget);

        } catch (error) {
            console.error(
                'Chat Support: Widget initialization failed:',
                error.message
            );
        }
    }

    // --------------------------------------------------
    // CREATE WIDGET UI
    // --------------------------------------------------

    function createWidgetUI(widget) {
        const appearance = widget.appearance || {};

        const primaryColor =
            appearance.primaryColor || '#2563eb';

        const position =
            appearance.position === 'bottom-left'
                ? 'chat-support-left'
                : 'chat-support-right';

        const welcomeMessage =
            appearance.welcomeMessage ||
            'Hi! How can we help you?';

        const root = document.createElement('div');

        root.className = `chat-support-widget ${position}`;

        root.innerHTML = `
            <div class="chat-support-window" hidden>

                <div class="chat-support-header">
                    <div class="chat-support-header-info">
                        <h3 class="chat-support-title"></h3>
                        <p class="chat-support-subtitle">
                            We typically reply shortly
                        </p>
                    </div>

                    <button
                        type="button"
                        class="chat-support-close"
                        aria-label="Close chat"
                    >
                        &times;
                    </button>
                </div>

                <div class="chat-support-body">

                    <div class="chat-support-start">

                        <div class="chat-support-welcome"></div>

                        <div class="chat-support-start-card">

                            <h4>Start a conversation</h4>

                            <p>
                                Please enter your details below.
                            </p>

                            <form class="chat-support-start-form">

                                <input
                                    class="chat-support-name"
                                    type="text"
                                    placeholder="Your name"
                                    minlength="2"
                                    maxlength="80"
                                    required
                                />

                                <input
                                    class="chat-support-email"
                                    type="email"
                                    placeholder="Your email"
                                    required
                                />

                                <p
                                    class="chat-support-error chat-support-start-error"
                                    role="alert"
                                ></p>

                                <button
                                    class="chat-support-start-button"
                                    type="submit"
                                >
                                    Start Chat
                                </button>

                            </form>
                        </div>
                    </div>

                    <div class="chat-support-conversation" hidden>

                        <div class="chat-support-conversation-label">
                            Conversation started
                        </div>

                        <div class="chat-support-messages"></div>

                    </div>

                </div>

                <div class="chat-support-composer" hidden>

                    <p
                        class="chat-support-error chat-support-message-error"
                        role="alert"
                    ></p>

                    <form class="chat-support-message-form">

                        <input
                            class="chat-support-message-input"
                            type="text"
                            placeholder="Type your message..."
                            maxlength="5000"
                            autocomplete="off"
                        />

                        <button
                            type="submit"
                            class="chat-support-send"
                            aria-label="Send message"
                        >
                            <svg
                                viewBox="0 0 24 24"
                                width="19"
                                height="19"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="2"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                            >
                                <path d="m22 2-7 20-4-9-9-4Z"></path>
                                <path d="M22 2 11 13"></path>
                            </svg>
                        </button>

                    </form>

                </div>

            </div>

            <button
                type="button"
                class="chat-support-launcher"
                aria-label="Open chat"
            >
                <svg
                    class="chat-support-chat-icon"
                    viewBox="0 0 24 24"
                    width="25"
                    height="25"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"></path>
                </svg>

                <svg
                    class="chat-support-close-icon"
                    viewBox="0 0 24 24"
                    width="25"
                    height="25"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                >
                    <path d="M18 6 6 18"></path>
                    <path d="m6 6 12 12"></path>
                </svg>
            </button>
        `;

        document.body.appendChild(root);

        // --------------------------------------------------
        // DOM REFERENCES
        // --------------------------------------------------

        const windowElement = root.querySelector(
            '.chat-support-window'
        );

        const launcher = root.querySelector(
            '.chat-support-launcher'
        );

        const closeButton = root.querySelector(
            '.chat-support-close'
        );

        const titleElement = root.querySelector(
            '.chat-support-title'
        );

        const welcomeElement = root.querySelector(
            '.chat-support-welcome'
        );

        const startSection = root.querySelector(
            '.chat-support-start'
        );

        const conversationSection = root.querySelector(
            '.chat-support-conversation'
        );

        const composer = root.querySelector(
            '.chat-support-composer'
        );

        const startForm = root.querySelector(
            '.chat-support-start-form'
        );

        const messageForm = root.querySelector(
            '.chat-support-message-form'
        );

        const nameInput = root.querySelector(
            '.chat-support-name'
        );

        const emailInput = root.querySelector(
            '.chat-support-email'
        );

        const messageInput = root.querySelector(
            '.chat-support-message-input'
        );

        const messagesContainer = root.querySelector(
            '.chat-support-messages'
        );

        const startButton = root.querySelector(
            '.chat-support-start-button'
        );

        const sendButton = root.querySelector(
            '.chat-support-send'
        );

        const startError = root.querySelector(
            '.chat-support-start-error'
        );

        const messageError = root.querySelector(
            '.chat-support-message-error'
        );

        // --------------------------------------------------
        // WIDGET STATE
        // --------------------------------------------------

        let conversationId = null;
        let socket = null;
        let chatStarted = false;
        let sending = false;
        let isVisitorTyping = false;
        let typingTimeout = null;
        let agentTypingTimeout = null;
        let isAgentTyping = false;

        let messages = [];

        titleElement.textContent = widget.name || 'Live Chat';
        welcomeElement.textContent = welcomeMessage;

        root.style.setProperty(
            '--chat-support-primary',
            primaryColor
        );

        // --------------------------------------------------
        // OPEN / CLOSE WIDGET
        // --------------------------------------------------

        function setOpen(isOpen) {
            windowElement.hidden = !isOpen;

            launcher.setAttribute(
                'aria-label',
                isOpen ? 'Close chat' : 'Open chat'
            );

            root.classList.toggle(
                'chat-support-open',
                isOpen
            );

            if (isOpen && chatStarted) {
                scrollToBottom();
            }
        }

        launcher.addEventListener('click', () => {
            setOpen(windowElement.hidden);
        });

        closeButton.addEventListener('click', () => {
            setOpen(false);
        });

        // --------------------------------------------------
        // ERROR HANDLING
        // --------------------------------------------------

        function showStartError(message) {
            startError.textContent = message || '';
        }

        function showMessageError(message) {
            messageError.textContent = message || '';
        }

        // --------------------------------------------------
        // MESSAGE RENDERING
        // --------------------------------------------------

        function mergeMessages(existing, incoming) {
            const map = new Map();

            [...existing, ...incoming].forEach((message) => {
                if (message?._id) {
                    map.set(message._id, message);
                }
            });

            return Array.from(map.values()).sort(
                (a, b) =>
                    new Date(a.createdAt || 0) -
                    new Date(b.createdAt || 0)
            );
        }

        function formatTime(date) {
            if (!date) return '';

            return new Date(date).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
            });
        }

        function renderMessages() {
            messagesContainer.replaceChildren();

            messages.forEach((message) => {
                const isVisitor =
                    message.senderType === 'visitor';

                const row = document.createElement('div');

                row.className = isVisitor
                    ? 'chat-support-message-row chat-support-visitor-row'
                    : 'chat-support-message-row chat-support-agent-row';

                const bubble = document.createElement('div');

                bubble.className = isVisitor
                    ? 'chat-support-bubble chat-support-visitor-bubble'
                    : 'chat-support-bubble chat-support-agent-bubble';

                const content = document.createElement('p');

                content.className = 'chat-support-message-content';
                content.textContent = message.content || '';

                const time = document.createElement('span');

                time.className = 'chat-support-message-time';
                time.textContent = formatTime(message.createdAt);

                bubble.appendChild(content);
                bubble.appendChild(time);
                row.appendChild(bubble);

                messagesContainer.appendChild(row);
            });

            if (isAgentTyping) {
                const typing = document.createElement('div');

                typing.className =
                    'chat-support-message-row chat-support-agent-row';

                typing.innerHTML = `
                    <div class="chat-support-typing">
                        <span></span>
                        <span></span>
                        <span></span>
                    </div>
                `;

                messagesContainer.appendChild(typing);
            }

            if (messages.length === 0 && !isAgentTyping) {
                const empty = document.createElement('p');

                empty.className = 'chat-support-empty';
                empty.textContent =
                    'No messages yet. Send us a message!';

                messagesContainer.appendChild(empty);
            }

            scrollToBottom();
        }

        function scrollToBottom() {
            requestAnimationFrame(() => {
                messagesContainer.scrollTop =
                    messagesContainer.scrollHeight;
            });
        }

        function saveMessages() {
            setStoredValue(
                storageKeys.messages,
                JSON.stringify(messages)
            );

            if (conversationId) {
                setStoredValue(
                    storageKeys.conversation,
                    conversationId
                );
            }
        }

        function addMessage(message) {
            if (!message?._id) return;

            messages = mergeMessages(messages, [message]);

            saveMessages();
            renderMessages();
        }

        // --------------------------------------------------
        // FETCH MESSAGE HISTORY
        // --------------------------------------------------

        async function fetchMessages() {
            if (!conversationId) return;

            const { visitorId } = getVisitorIdentity();

            const query = new URLSearchParams({
                publicKey,
                visitorId,
            });

            const data = await apiRequest(
                `/conversations/visitor/${conversationId}/messages?${query}`
            );

            messages = mergeMessages(
                messages,
                Array.isArray(data.messages)
                    ? data.messages
                    : []
            );

            saveMessages();
            renderMessages();
        }

        // --------------------------------------------------
        // VISITOR TYPING
        // --------------------------------------------------

        function stopVisitorTyping() {
            if (typingTimeout) {
                clearTimeout(typingTimeout);
                typingTimeout = null;
            }

            if (!isVisitorTyping) return;

            if (socket?.connected && conversationId) {
                socket.emit('typing:stop', {
                    conversationId,
                });
            }

            isVisitorTyping = false;
        }

        function handleVisitorTyping(value) {
            if (!socket?.connected || !conversationId) return;

            if (!value.trim()) {
                stopVisitorTyping();
                return;
            }

            if (!isVisitorTyping) {
                socket.emit('typing:start', {
                    conversationId,
                });

                isVisitorTyping = true;
            }

            if (typingTimeout) {
                clearTimeout(typingTimeout);
            }

            typingTimeout = setTimeout(() => {
                stopVisitorTyping();
            }, 1000);
        }

        messageInput.addEventListener('input', () => {
            handleVisitorTyping(messageInput.value);
        });

        messageInput.addEventListener('blur', stopVisitorTyping);

        // --------------------------------------------------
        // AGENT TYPING
        // --------------------------------------------------

        function handleAgentTyping(data) {
            if (!data || data.conversationId !== conversationId) {
                return;
            }

            if (data.role !== 'agent') return;

            isAgentTyping = Boolean(data.isTyping);

            if (agentTypingTimeout) {
                clearTimeout(agentTypingTimeout);
                agentTypingTimeout = null;
            }

            if (isAgentTyping) {
                agentTypingTimeout = setTimeout(() => {
                    isAgentTyping = false;
                    renderMessages();
                }, 3000);
            }

            renderMessages();
        }

        // --------------------------------------------------
        // SOCKET CONNECTION
        // --------------------------------------------------

        async function connectVisitorSocket() {
            try {
                const io = await loadSocketClient();

                const { visitorId } = getVisitorIdentity();

                socket = io(socketUrl, {
                    autoConnect: false,
                    transports: ['websocket', 'polling'],
                    auth: {
                        role: 'visitor',
                        publicKey,
                        visitorId,
                        currentPage: window.location.href,
                    },
                });

                socket.on('connect', () => {
                    socket.emit(
                        'conversation:join',
                        { conversationId },
                        async (response) => {
                            if (!response?.success) {
                                showMessageError(
                                    response?.message ||
                                    'Unable to join conversation.'
                                );

                                return;
                            }

                            showMessageError('');

                            try {
                                await fetchMessages();
                            } catch (error) {
                                showMessageError(error.message);
                            }
                        }
                    );
                });

                socket.on('message:new', (message) => {
                    const incomingConversationId =
                        typeof message?.conversation === 'object'
                            ? message.conversation?._id
                            : message?.conversation;

                    if (
                        incomingConversationId !== conversationId
                    ) {
                        return;
                    }

                    addMessage(message);

                    isAgentTyping = false;

                    if (agentTypingTimeout) {
                        clearTimeout(agentTypingTimeout);
                        agentTypingTimeout = null;
                    }

                    renderMessages();
                });

                socket.on('typing:update', handleAgentTyping);

                socket.on('connect_error', (error) => {
                    console.error(
                        'Chat Support socket error:',
                        error.message
                    );

                    showMessageError(
                        'Live connection unavailable. Please try again shortly.'
                    );
                });

                socket.on('disconnect', () => {
                    stopVisitorTyping();

                    isAgentTyping = false;
                    renderMessages();
                });

                socket.connect();

            } catch (error) {
                console.error(
                    'Chat Support socket initialization error:',
                    error
                );

                showMessageError(
                    'Unable to connect to live chat.'
                );
            }
        }

        // --------------------------------------------------
        // START CONVERSATION
        // --------------------------------------------------

        async function startChat(event) {
            event.preventDefault();

            const name = nameInput.value.trim();
            const email = emailInput.value.trim();

            if (name.length < 2) {
                showStartError('Name must contain at least 2 characters.');
                return;
            }

            if (!email) {
                showStartError('Please enter your email.');
                return;
            }

            startButton.disabled = true;
            startButton.textContent = 'Starting chat...';

            showStartError('');

            try {
                await trackVisitor();

                await identifyVisitor(name, email);

                const conversation = await createOrGetConversation();

                conversationId = conversation._id;
                chatStarted = true;
                messages = [];

                setStoredValue(storageKeys.name, name);
                setStoredValue(storageKeys.email, email);
                setStoredValue(storageKeys.conversation, conversationId);
                setStoredValue(storageKeys.messages, '[]');

                showConversationUI();

                await fetchMessages();
                await connectVisitorSocket();

            } catch (error) {
                console.error('Start chat error:', error);

                showStartError(
                    error.message || 'Unable to start chat.'
                );

            } finally {
                startButton.disabled = false;
                startButton.textContent = 'Start Chat';
            }
        }

        startForm.addEventListener('submit', startChat);

        // --------------------------------------------------
        // SHOW CONVERSATION UI
        // --------------------------------------------------

        function showConversationUI() {
            chatStarted = true;

            startSection.hidden = true;
            conversationSection.hidden = false;
            composer.hidden = false;

            renderMessages();
        }

        // --------------------------------------------------
        // SEND MESSAGE
        // --------------------------------------------------

        async function sendMessage(event) {
            event.preventDefault();

            const content = messageInput.value.trim();

            if (!content || !conversationId || sending) return;

            if (content.length > 5000) {
                showMessageError(
                    'Message cannot exceed 5000 characters.'
                );

                return;
            }

            if (!socket?.connected) {
                showMessageError(
                    'Chat server is disconnected. Please try again.'
                );

                return;
            }

            sending = true;
            sendButton.disabled = true;

            showMessageError('');
            stopVisitorTyping();

            socket.emit(
                'message:send',
                {
                    conversationId,
                    content,
                },
                (response) => {
                    sending = false;
                    sendButton.disabled = false;

                    if (!response?.success) {
                        showMessageError(
                            response?.message ||
                            'Unable to send message.'
                        );

                        return;
                    }

                    if (response.data) {
                        addMessage(response.data);
                    }

                    messageInput.value = '';
                    showMessageError('');
                    messageInput.focus();
                }
            );
        }

        messageForm.addEventListener('submit', sendMessage);

        // --------------------------------------------------
        // RESTORE PREVIOUS CONVERSATION
        // --------------------------------------------------

        async function restoreConversation() {
            const savedName = getStoredValue(storageKeys.name);
            const savedEmail = getStoredValue(storageKeys.email);

            if (!savedName || !savedEmail) return;

            nameInput.value = savedName;
            emailInput.value = savedEmail;

            const cachedMessages = getStoredValue(
                storageKeys.messages
            );

            if (cachedMessages) {
                try {
                    const parsed = JSON.parse(cachedMessages);

                    if (Array.isArray(parsed)) {
                        messages = parsed;
                    }
                } catch {
                    messages = [];
                }
            }

            startButton.disabled = true;
            startButton.textContent = 'Restoring chat...';

            try {
                await trackVisitor();

                const conversation = await createOrGetConversation();

                const savedConversationId = getStoredValue(
                    storageKeys.conversation
                );

                conversationId = conversation._id;

                if (
                    savedConversationId &&
                    savedConversationId !== conversationId
                ) {
                    messages = [];
                }

                setStoredValue(
                    storageKeys.conversation,
                    conversationId
                );

                showConversationUI();

                await fetchMessages();
                await connectVisitorSocket();

            } catch (error) {
                console.error(
                    'Conversation restore error:',
                    error
                );

                showStartError(
                    error.message || 'Unable to restore conversation.'
                );

                startSection.hidden = false;
                conversationSection.hidden = true;
                composer.hidden = true;

            } finally {
                startButton.disabled = false;
                startButton.textContent = 'Start Chat';
            }
        }

        // Restore existing visitor session if available.
        restoreConversation();
    }

    // --------------------------------------------------
    // START
    // --------------------------------------------------

    function start() {
        initializeWidget();
    }

    if (document.readyState === 'loading') {
        document.addEventListener(
            'DOMContentLoaded',
            start,
            { once: true }
        );
    } else {
        start();
    }
})();