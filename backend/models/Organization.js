
import mongoose from 'mongoose';

const organizationSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: [true, 'Organization name is required'],
            trim: true,
            minlength: 2,
            maxlength: 100,
        },

        slug: {
            type: String,
            required: [true, 'Organization slug is required'],
            unique: true,
            lowercase: true,
            trim: true,
        },

        owner: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },

        status: {
            type: String,
            enum: ['active', 'suspended', 'deleted'],
            default: 'active',
        },
    },
    {
        timestamps: true,
    }
);

const Organization = mongoose.model(
    'Organization',
    organizationSchema
);

export default Organization;
