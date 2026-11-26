
import mongoose from 'mongoose';

const widgetSchema = new mongoose.Schema(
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
            unique: true,
        },

        publicKey: {
            type: String,
            required: true,
            unique: true,
            immutable: true,
        },

        name: {
            type: String,
            default: 'Live Chat Widget',
            trim: true,
        },

        appearance: {
            primaryColor: {
                type: String,
                default: '#2563eb',
            },

            position: {
                type: String,
                enum: ['bottom-right', 'bottom-left'],
                default: 'bottom-right',
            },

            welcomeMessage: {
                type: String,
                default: 'Hi! How can we help you?',
            },
        },

        isEnabled: {
            type: Boolean,
            default: true,
        },
    },
    {
        timestamps: true,
    }
);

const Widget = mongoose.model('Widget', widgetSchema);

export default Widget;
