
import React from 'react';
import { createRoot } from 'react-dom/client';

import VisitorChatWidget from './VisitorChatWidget';
import { connectWidgetVisitorSocket } from './widget-socket';

import widgetStyles from './widget.css?inline';

// Capture the currently executing script immediately.
const installationScript = document.currentScript;

async function initializeWidget(script) {
    if (!script) {
        console.error('Chat Support: Installation script not found.');
        return;
    }

    const publicKey = script.dataset.widgetKey;

    if (!publicKey) {
        console.error('Chat Support: Widget public key is missing.');
        return;
    }

    // Production API URL.
    const apiUrl = (
        script.dataset.apiUrl ||
        'https://live-chat-support-webapp.onrender.com/api'
    ).replace(/\/+$/, '');

    // Production Socket.IO URL.
    const socketUrl = (
        script.dataset.socketUrl ||
        'https://live-chat-support-webapp.onrender.com'
    ).replace(/\/+$/, '');

    try {
        console.log('Chat Support: Initializing widget...');
        console.log('Chat Support: API URL:', apiUrl);

        // Fetch public widget configuration.
        const response = await fetch(
            `${apiUrl}/widgets/public/${encodeURIComponent(publicKey)}`
        );

        const data = await response.json();

        if (!response.ok || !data.success || !data.widget) {
            throw new Error(
                data.message || 'Unable to load widget configuration.'
            );
        }

        // Avoid mounting the same widget more than once.
        const hostId = `chat-support-widget-${publicKey}`;

        if (document.getElementById(hostId)) {
            return;
        }

        // Create widget host.
        const host = document.createElement('div');
        host.id = hostId;

        document.body.appendChild(host);

        // Create isolated Shadow DOM.
        const shadowRoot = host.attachShadow({
            mode: 'open',
        });

        // Inject widget CSS.
        const style = document.createElement('style');
        style.textContent = widgetStyles;
        shadowRoot.appendChild(style);

        // Create React mount point.
        const mountPoint = document.createElement('div');
        shadowRoot.appendChild(mountPoint);

        const root = createRoot(mountPoint);

        root.render(
            <React.StrictMode>
                <VisitorChatWidget
                    widget={data.widget}
                    apiUrl={apiUrl}
                    connectSocket={(config) =>
                        connectWidgetVisitorSocket({
                            ...config,
                            socketUrl,
                        })
                    }
                />
            </React.StrictMode>
        );

        console.log('Chat Support: Widget initialized successfully.');

    } catch (error) {
        console.error(
            'Chat Support Widget:',
            error
        );
    }
}

// Wait until body exists before mounting.
function startWidget() {
    initializeWidget(installationScript);
}

if (document.body) {
    startWidget();
} else {
    document.addEventListener('DOMContentLoaded', startWidget, {
        once: true,
    });
}
