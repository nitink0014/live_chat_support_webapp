
import mongoose from 'mongoose';

const visitorSchema = new mongoose.Schema(
    {
        organization: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Organization',
            required: true,
            index: true,
        },

        property: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Property',
            required: true,
            index: true,
        },

        widget: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Widget',
            required: true,
        },

        // Visitor identification
        visitorId: {
            type: String,
            required: true,
            trim: true,
        },

        browserId: {
            type: String,
            required: true,
            trim: true,
        },

        // Personal information
        name: {
            type: String,
            trim: true,
            default: null,
        },

        email: {
            type: String,
            lowercase: true,
            trim: true,
            default: null,
        },

        // Network information
        ipAddress: {
            type: String,
            default: null,
            select: false,
        },

        // Browser information
        browserName: {
            type: String,
            default: 'Unknown',
        },

        browserVersion: {
            type: String,
            default: null,
        },

        userAgent: {
            type: String,
            default: null,
        },

        // Operating system
        operatingSystem: {
            type: String,
            default: 'Unknown',
        },

        operatingSystemVersion: {
            type: String,
            default: null,
        },

        // Device information
        device: {
            type: String,
            enum: ['desktop', 'mobile', 'tablet', 'unknown'],
            default: 'unknown',
        },

        // Website activity
        currentPage: {
            type: String,
            default: null,
        },

        referrer: {
            type: String,
            default: null,
        },

        // Online activity
        isOnline: {
            type: Boolean,
            default: false,
        },

        lastSeen: {
            type: Date,
            default: Date.now,
        },
    },
    {
        timestamps: true,
    }
);

// Unique visitor per property
visitorSchema.index(
    { property: 1, visitorId: 1 },
    { unique: true }
);

// Browser lookup within a property
visitorSchema.index(
    { property: 1, browserId: 1 }
);

const Visitor = mongoose.model('Visitor', visitorSchema);

export default Visitor;
