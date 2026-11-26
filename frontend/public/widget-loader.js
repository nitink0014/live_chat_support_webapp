
(function () {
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

    const widgetScript = document.createElement('script');

    widgetScript.src = widgetUrl.href;
    widgetScript.async = true;

    widgetScript.dataset.widgetKey = publicKey;

    if (installationScript.dataset.apiUrl) {
        widgetScript.dataset.apiUrl =
            installationScript.dataset.apiUrl;
    }

    if (installationScript.dataset.socketUrl) {
        widgetScript.dataset.socketUrl =
            installationScript.dataset.socketUrl;
    }

    widgetScript.onerror = function () {
        console.error('Chat Support: Unable to load widget.js');
    };

    document.head.appendChild(widgetScript);
})();
