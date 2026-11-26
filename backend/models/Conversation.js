
import mongoose from 'mongoose';

const conversationSchema = new mongoose.Schema(
    {
        // Tenant information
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

        // Website widget
        widget: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Widget',
            required: true,
        },

        // Customer who started the conversation
        visitor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Visitor',
            required: true,
        },

        // Agent assigned to handle the conversation
        assignedAgent: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null,
        },

        // Conversation status
        status: {
            type: String,
            enum: ['open', 'closed'],
            default: 'open',
        },

        // Last message preview
        lastMessage: {
            type: String,
            default: '',
            maxlength: 5000,
        },

        lastMessageSenderType: {
            type: String,
            enum: ['visitor', 'agent', 'system'],
            default: null,
        },

        lastMessageAt: {
            type: Date,
            default: Date.now,
        },

        // Closing information
        closedAt: {
            type: Date,
            default: null,
        },

        closedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null,
        },
    },
    {
        timestamps: true,
    }
);

// Efficient property-level conversation queries
conversationSchema.index({
    organization: 1,
    property: 1,
    status: 1,
    lastMessageAt: -1,
});

// Find conversations belonging to a visitor
conversationSchema.index({
    widget: 1,
    visitor: 1,
    createdAt: -1,
});


// Find conversations assigned to an agent
conversationSchema.index({
    organization: 1,
    property: 1,
    assignedAgent: 1,
    status: 1,
});

const Conversation = mongoose.model(
    'Conversation',
    conversationSchema
);

export default Conversation;
