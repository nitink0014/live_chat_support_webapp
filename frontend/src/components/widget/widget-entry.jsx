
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

    const apiUrl = (
        script.dataset.apiUrl ||
        'http://localhost:5000/api'
    ).replace(/\/+$/, '');

    const socketUrl = (
        script.dataset.socketUrl ||
        new URL(apiUrl).origin
    ).replace(/\/+$/, '');

    try {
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

        // Create widget host.
        const host = document.createElement('div');

        host.id = `chat-support-widget-${publicKey}`;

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

    } catch (error) {
        console.error(
            'Chat Support Widget:',
            error.message
        );
    }
}

// Start initialization using the captured script.
initializeWidget(installationScript);
