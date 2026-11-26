
import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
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

        recipient: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },

        type: {
            type: String,
            enum: [
                'new_conversation',
                'new_message',
                'conversation_assigned',
                'conversation_transferred',
                'ticket_created',
                'ticket_updated',
                'system',
            ],
            required: true,
        },

        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 150,
        },

        message: {
            type: String,
            required: true,
            maxlength: 500,
        },

        relatedConversation: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Conversation',
            default: null,
        },

        relatedTicket: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Ticket',
            default: null,
        },

        isRead: {
            type: Boolean,
            default: false,
        },

        readAt: {
            type: Date,
            default: null,
        },
    },
    {
        timestamps: true,
    }
);

// Efficient notification queries for each property and agent
notificationSchema.index({
    property: 1,
    recipient: 1,
    isRead: 1,
    createdAt: -1,
});

const Notification = mongoose.model(
    'Notification',
    notificationSchema
);

export default Notification;
