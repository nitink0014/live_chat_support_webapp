
import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema(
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

        conversation: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Conversation',
            required: true,
            index: true,
        },

        // Who sent the message?
        senderType: {
            type: String,
            enum: ['visitor', 'agent', 'system'],
            required: true,
        },

        sender: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null,
        },

        content: {
            type: String,
            trim: true,
            maxlength: 10000,
            default: '',
        },

        messageType: {
            type: String,
            enum: ['text', 'image', 'file', 'system'],
            default: 'text',
        },

        // File attachments
        attachments: [
            {
                fileName: {
                    type: String,
                    trim: true,
                },

                fileUrl: {
                    type: String,
                },

                mimeType: {
                    type: String,
                },

                fileSize: {
                    type: Number,
                },
            },
        ],

        // Delivery and read status
        status: {
            type: String,
            enum: ['sent', 'delivered', 'read', 'failed'],
            default: 'sent',
        },

        deliveredAt: {
            type: Date,
            default: null,
        },

        readAt: {
            type: Date,
            default: null,
        },

        editedAt: {
            type: Date,
            default: null,
        },

        isDeleted: {
            type: Boolean,
            default: false,
        },
    },
    {
        timestamps: true,
    }
);

// Efficient message history retrieval
messageSchema.index({
    conversation: 1,
    createdAt: 1,
});

const Message = mongoose.model('Message', messageSchema);

export default Message;
