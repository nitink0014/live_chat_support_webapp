
self.addEventListener('push', (event) => {
    if (!event.data) return;

    let data;

    try {
        data = event.data.json();
    } catch {
        data = {
            title: 'Chat Support',
            body: event.data.text(),
        };
    }

    const title = data.title || 'Chat Support';

    const options = {
        body: data.body || 'You have a new notification.',
        icon: data.icon || '/icons/notification-icon.png',
        badge: '/icons/notification-badge.png',
        data: {
            url: data.url || '/agent/dashboard',
        },
        tag: data.tag || 'chat-support-notification',
        renotify: true,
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
    ).href;

    event.waitUntil(
        clients.matchAll({
            type: 'window',
            includeUncontrolled: true,
        }).then((windowClients) => {
            for (const client of windowClients) {
                if (client.url.startsWith(self.location.origin)) {
                    client.navigate(targetUrl);
                    return client.focus();
                }
            }

            return clients.openWindow(targetUrl);
        })
    );
});
