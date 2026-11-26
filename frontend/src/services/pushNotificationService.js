
import api from './api.js';

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY;

const urlBase64ToUint8Array = (base64String) => {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);

    const base64 = (base64String + padding)
        .replace(/-/g, '+')
        .replace(/_/g, '/');

    const rawData = window.atob(base64);

    return Uint8Array.from(
        [...rawData].map((char) => char.charCodeAt(0))
    );
};

export const registerServiceWorker = async () => {
    if (!('serviceWorker' in navigator)) {
        throw new Error('Service workers are not supported.');
    }

    return navigator.serviceWorker.register('/service-worker.js');
};

export const getPushSubscriptionStatus = async () => {
    if (
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window)
    ) {
        return {
            supported: false,
            permission: 'unsupported',
            subscribed: false,
        };
    }

    const registration = await navigator.serviceWorker.getRegistration();

    const subscription = registration
        ? await registration.pushManager.getSubscription()
        : null;

    return {
        supported: true,
        permission: Notification.permission,
        subscribed: Boolean(subscription),
    };
};

export const subscribeToPushNotifications = async ({
    deviceType,
    browser,
}) => {
    if (!VAPID_PUBLIC_KEY) {
        throw new Error('VAPID public key is missing from frontend .env.');
    }

    const registration = await registerServiceWorker();

    let permission = Notification.permission;

    if (permission === 'default') {
        permission = await Notification.requestPermission();
    }

    if (permission !== 'granted') {
        throw new Error('Please allow notifications in your browser.');
    }

    let subscription =
        await registration.pushManager.getSubscription();

    if (!subscription) {
        subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(
                VAPID_PUBLIC_KEY
            ),
        });
    }

    const response = await api.post('/notifications/subscribe', {
        subscription: subscription.toJSON(),
        deviceType,
        browser,
    });

    return response.data;
};

export const unsubscribeFromPushNotifications = async () => {
    const registration = await navigator.serviceWorker.getRegistration();

    if (!registration) return;

    const subscription =
        await registration.pushManager.getSubscription();

    if (!subscription) return;

    await api.delete('/notifications/unsubscribe', {
        data: {
            endpoint: subscription.endpoint,
        },
    });

    await subscription.unsubscribe();
};
