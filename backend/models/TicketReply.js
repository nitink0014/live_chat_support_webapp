
import mongoose from 'mongoose';

const ticketReplySchema = new mongoose.Schema(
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

        ticket: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Ticket',
            required: true,
            index: true,
        },

        senderType: {
            type: String,
            enum: ['customer', 'agent', 'system'],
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

        // Internal notes are visible only to authorized staff.
        isInternal: {
            type: Boolean,
            default: false,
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

// Retrieve ticket replies in chronological order.
ticketReplySchema.index({
    ticket: 1,
    createdAt: 1,
});

const TicketReply = mongoose.model(
    'TicketReply',
    ticketReplySchema
);

export default TicketReply;
