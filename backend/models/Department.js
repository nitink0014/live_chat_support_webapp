
import mongoose from 'mongoose';

const departmentSchema = new mongoose.Schema(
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

        name: {
            type: String,
            required: [true, 'Department name is required'],
            trim: true,
            minlength: 2,
            maxlength: 80,
        },

        description: {
            type: String,
            trim: true,
            maxlength: 300,
            default: '',
        },

        members: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'User',
            },
        ],

        isActive: {
            type: Boolean,
            default: true,
        },
    },
    {
        timestamps: true,
    }
);

// Department names must be unique within a property.
departmentSchema.index(
    { property: 1, name: 1 },
    { unique: true }
);

const Department = mongoose.model(
    'Department',
    departmentSchema
);

export default Department;
