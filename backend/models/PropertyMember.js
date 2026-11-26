
import mongoose from 'mongoose';

const propertyMemberSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },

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

        role: {
            type: String,
            enum: ['admin', 'agent'],
            default: 'agent',
            required: true,
        },

        permissions: {
            manageAgents: {
                type: Boolean,
                default: false,
            },

            manageSettings: {
                type: Boolean,
                default: false,
            },

            manageWidget: {
                type: Boolean,
                default: false,
            },

            manageConversations: {
                type: Boolean,
                default: true,
            },

            viewReports: {
                type: Boolean,
                default: false,
            },
        },

        status: {
            type: String,
            enum: ['active', 'inactive', 'suspended'],
            default: 'active',
        },

        joinedAt: {
            type: Date,
            default: Date.now,
        },
    },
    {
        timestamps: true,
    }
);

// A user can have only one membership per property.
propertyMemberSchema.index(
    { user: 1, property: 1 },
    { unique: true }
);

const PropertyMember = mongoose.model(
    'PropertyMember',
    propertyMemberSchema
);

export default PropertyMember;
