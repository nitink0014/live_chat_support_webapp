
import mongoose from 'mongoose';

const conversationReadSchema = new mongoose.Schema(
    {
        conversation: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Conversation',
            required: true,
        },

        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },

        lastReadAt: {
            type: Date,
            default: Date.now,
        },
    },
    { timestamps: true }
);

conversationReadSchema.index(
    { conversation: 1, user: 1 },
    { unique: true }
);

export default mongoose.model(
    'ConversationRead',
    conversationReadSchema
);
