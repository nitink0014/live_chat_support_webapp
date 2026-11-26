
import mongoose from 'mongoose';

const invitationSchema = new mongoose.Schema(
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

        invitedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },

        email: {
            type: String,
            required: true,
            lowercase: true,
            trim: true,
        },

        role: {
            type: String,
            enum: ['admin', 'agent'],
            required: true,
        },

        tokenHash: {
            type: String,
            required: true,
            select: false,
        },

        status: {
            type: String,
            enum: ['pending', 'accepted', 'expired', 'revoked'],
            default: 'pending',
        },

        expiresAt: {
            type: Date,
            required: true,
        },

        acceptedAt: {
            type: Date,
            default: null,
        },
    },
    {
        timestamps: true,
    }
);

// Avoid duplicate pending invitations for the same email and property.
invitationSchema.index(
    { email: 1, property: 1 },
    {
        unique: true,
        partialFilterExpression: { status: 'pending' },
    }
);

const Invitation = mongoose.model('Invitation', invitationSchema);

export default Invitation;
