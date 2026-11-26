
import mongoose from 'mongoose';

const ticketSchema = new mongoose.Schema(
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

        ticketNumber: {
            type: String,
            required: true,
            trim: true,
        },

        // Customer information
        visitor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Visitor',
            default: null,
        },

        requester: {
            name: {
                type: String,
                required: true,
                trim: true,
            },

            email: {
                type: String,
                required: true,
                lowercase: true,
                trim: true,
            },
        },

        // Optional link to the original live chat
        conversation: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Conversation',
            default: null,
        },

        // Ticket details
        subject: {
            type: String,
            required: true,
            trim: true,
            maxlength: 200,
        },

        description: {
            type: String,
            required: true,
            maxlength: 10000,
        },

        status: {
            type: String,
            enum: ['open', 'pending', 'resolved', 'closed'],
            default: 'open',
        },

        priority: {
            type: String,
            enum: ['low', 'normal', 'high', 'urgent'],
            default: 'normal',
        },

        source: {
            type: String,
            enum: ['chat', 'email', 'web', 'manual'],
            default: 'manual',
        },

        // Agent assignment
        assignedTo: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null,
        },

        department: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Department',
            default: null,
        },

        // Additional organization
        tags: {
            type: [String],
            default: [],
        },

        dueAt: {
            type: Date,
            default: null,
        },

        firstResponseAt: {
            type: Date,
            default: null,
        },

        resolvedAt: {
            type: Date,
            default: null,
        },

        closedAt: {
            type: Date,
            default: null,
        },
    },
    {
        timestamps: true,
    }
);

// Ticket numbers must be unique within a property.
ticketSchema.index(
    { property: 1, ticketNumber: 1 },
    { unique: true }
);

// Efficient ticket filtering
ticketSchema.index({
    property: 1,
    status: 1,
    createdAt: -1,
});

ticketSchema.index({
    property: 1,
    assignedTo: 1,
    status: 1,
});

const Ticket = mongoose.model('Ticket', ticketSchema);

export default Ticket;
