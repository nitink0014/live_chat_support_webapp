
import mongoose from 'mongoose';

const propertySchema = new mongoose.Schema(
    {
        organization: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Organization',
            required: true,
            index: true,
        },

        name: {
            type: String,
            required: [true, 'Property name is required'],
            trim: true,
            minlength: 2,
            maxlength: 100,
        },

        websiteUrl: {
            type: String,
            required: [true, 'Website URL is required'],
            trim: true,
        },

        allowedDomains: {
            type: [String],
            default: [],
        },

        status: {
            type: String,
            enum: ['active', 'inactive', 'suspended'],
            default: 'active',
        },

        // Soft deletion
        isDeleted: {
            type: Boolean,
            default: false,
            index: true,
        },

        deletedAt: {
            type: Date,
            default: null,
        },

        timezone: {
            type: String,
            default: 'UTC',
        },
    },
    {
        timestamps: true,
    }
);

const Property = mongoose.model('Property', propertySchema);

export default Property;
