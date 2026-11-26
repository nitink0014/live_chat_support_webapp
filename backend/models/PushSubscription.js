import mongoose from 'mongoose';

const pushSubscriptionSchema = new mongoose.Schema(
    {
        organization: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Organization',
            required: true,
        },

        property: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Property',
            required: true,
        },

        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },

        endpoint: {
            type: String,
            required: true,
            unique: true,
        },

        keys: {
            p256dh: {
                type: String,
                required: true,
            },
            auth: {
                type: String,
                required: true,
            },
        },

        deviceType: {
            type: String,
            enum: ['desktop', 'mobile', 'tablet', 'unknown'],
            default: 'unknown',
        },

        browser: {
            type: String,
            default: 'unknown',
        },

        isActive: {
            type: Boolean,
            default: true,
        },

        lastUsedAt: {
            type: Date,
            default: Date.now,
        },
    },
    {
        timestamps: true,
    }
);

pushSubscriptionSchema.index({ user: 1, property: 1, isActive: 1 });

const PushSubscription = mongoose.model(
    'PushSubscription',
    pushSubscriptionSchema
);

export default PushSubscription;