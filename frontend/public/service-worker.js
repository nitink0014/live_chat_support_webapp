
self.addEventListener('push', (event) => {
    if (!event.data) return;

    let data;

    try {
        data = event.data.json();
    } catch {
        data = {
            title: 'Bulk Chat',
            body: event.data.text(),
        };
    }

    const title = data.title || 'Chat Support';

    const options = {
        body: data.body || 'You have a new notification.',

        // Bulk Chat branding
        icon: data.icon || '/icons/notification-icon.png',

        // Use a dedicated monochrome badge when available.
        ...(data.badge && { badge: data.badge }),

        // Open the correct dashboard page.
        data: {
            url: data.url || '/agent/dashboard',
        },

        // Unique notification so new messages don't replace each other.
        tag: data.tag || `bulk-chat-${Date.now()}`,

        renotify: true,
        timestamp: Date.now(),

        // Android vibration pattern
        vibrate: [200, 100, 200],
    };

    event.waitUntil(
        self.registration.showNotification(title, options)
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();

    const targetUrl = new URL(
        event.notification.data?.url || '/agent/dashboard',
        self.location.origin
    );

    // Only allow navigation within your own website.
    if (targetUrl.origin !== self.location.origin) {
        return;
    }

    event.waitUntil(
        clients.matchAll({
            type: 'window',
            includeUncontrolled: true,
        }).then(async (windowClients) => {
            for (const client of windowClients) {
                if (client.url.startsWith(self.location.origin)) {
                    await client.navigate(targetUrl.href);
                    return client.focus();
                }
            }

            return clients.openWindow(targetUrl.href);
        })
    );
});
