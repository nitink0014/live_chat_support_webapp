
import PushSubscription from '../models/PushSubscription.js';

export const savePushSubscription = async (req, res) => {
    try {
        const { subscription, deviceType, browser } = req.body;

        if (
            !subscription?.endpoint ||
            !subscription?.keys?.p256dh ||
            !subscription?.keys?.auth
        ) {
            return res.status(400).json({
                success: false,
                message: 'Valid push subscription is required.',
            });
        }

        const { organizationId, propertyId } = req;

        if (!organizationId || !propertyId || !req.user?._id) {
            return res.status(403).json({
                success: false,
                message: 'Property access is required.',
            });
        }

        // Check whether this endpoint already belongs to another account.
        const existingSubscription = await PushSubscription.findOne({
            endpoint: subscription.endpoint,
        });

        if (
            existingSubscription &&
            existingSubscription.user.toString() !== req.user._id.toString()
        ) {
            return res.status(409).json({
                success: false,
                message: 'This device subscription belongs to another account.',
            });
        }

        const savedSubscription = await PushSubscription.findOneAndUpdate(
            {
                endpoint: subscription.endpoint,
                user: req.user._id,
            },
            {
                $set: {
                    organization: organizationId,
                    property: propertyId,
                    keys: subscription.keys,
                    deviceType: deviceType || 'unknown',
                    browser: browser || 'unknown',
                    isActive: true,
                    lastUsedAt: new Date(),
                },
            },
            {
                new: true,
                upsert: true,
                runValidators: true,
                setDefaultsOnInsert: true,
            }
        );

        return res.status(200).json({
            success: true,
            message: 'Device registered for push notifications.',
            subscriptionId: savedSubscription._id,
        });
    } catch (error) {
        console.error('Save push subscription error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to register this device.',
        });
    }
};

export const removePushSubscription = async (req, res) => {
    try {
        const { endpoint } = req.body;

        if (!endpoint) {
            return res.status(400).json({
                success: false,
                message: 'Subscription endpoint is required.',
            });
        }

        const result = await PushSubscription.deleteOne({
            endpoint,
            user: req.user._id,
            property: req.propertyId,
        });

        return res.status(200).json({
            success: true,
            message: 'Device subscription removed.',
            removed: result.deletedCount > 0,
        });
    } catch (error) {
        console.error('Remove push subscription error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to remove device subscription.',
        });
    }
};
