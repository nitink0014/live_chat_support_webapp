
import * as webpush from 'web-push';
import PushSubscription from '../models/PushSubscription.js';

const publicKey = process.env.VAPID_PUBLIC_KEY;
const privateKey = process.env.VAPID_PRIVATE_KEY;
const subject = process.env.VAPID_SUBJECT;

if (!publicKey || !privateKey || !subject) {
    throw new Error('Missing VAPID environment variables');
}

webpush.setVapidDetails(subject, publicKey, privateKey);

// Send push notification to all active devices of a user
export const sendPushNotification = async ({
    userId,
    propertyId,
    title,
    message,
    url = '/agent/dashboard',
}) => {
    const subscriptions = await PushSubscription.find({
        user: userId,
        property: propertyId,
        isActive: true,
    });

    const payload = JSON.stringify({
        title,
        body: message,
        url,
        icon: '/icons/notification-icon.png',
    });

    const results = await Promise.allSettled(
        subscriptions.map(async (subscription) => {
            try {
                await webpush.sendNotification(
                    {
                        endpoint: subscription.endpoint,
                        keys: subscription.keys,
                    },
                    payload
                );

                await PushSubscription.updateOne(
                    { _id: subscription._id },
                    { $set: { lastUsedAt: new Date() } }
                );

                return { success: true };
            } catch (error) {
                // Remove expired or invalid browser subscriptions
                if (error.statusCode === 404 || error.statusCode === 410) {
                    await PushSubscription.deleteOne({
                        _id: subscription._id,
                    });
                }

                throw error;
            }
        })
    );

    return {
        totalDevices: subscriptions.length,
        successful: results.filter(
            (result) => result.status === 'fulfilled'
        ).length,
        failed: results.filter(
            (result) => result.status === 'rejected'
        ).length,
    };
};
