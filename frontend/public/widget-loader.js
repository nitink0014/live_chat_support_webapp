
(function () {
    'use strict';

    const installationScript = document.currentScript;

    if (!installationScript) {
        console.error('Chat Support: Installation script not found.');
        return;
    }

    const publicKey = installationScript.dataset.widgetKey;

    if (!publicKey) {
        console.error('Chat Support: Widget public key is missing.');
        return;
    }

    const scriptUrl = new URL(installationScript.src);
    const widgetUrl = new URL('widget.js', scriptUrl);

    // Cache-busting version. Update when deploying new widget code.
    widgetUrl.searchParams.set('v', '20261130-1');

    const widgetScript = document.createElement('script');

    widgetScript.src = widgetUrl.href;
    widgetScript.async = true;

    widgetScript.dataset.widgetKey = publicKey;

    widgetScript.dataset.apiUrl =
        installationScript.dataset.apiUrl ||
        'https://live-chat-support-webapp.onrender.com/api';

    widgetScript.dataset.socketUrl =
        installationScript.dataset.socketUrl ||
        'https://live-chat-support-webapp.onrender.com';

    widgetScript.onerror = function () {
        console.error(
            'Chat Support: Unable to load widget.js',
            widgetScript.src
        );
    };

    function loadWidget() {
        document.head.appendChild(widgetScript);
    }

    if (document.head) {
        loadWidget();
    } else {
        document.addEventListener('DOMContentLoaded', loadWidget, {
            once: true
        });
    }
})();
