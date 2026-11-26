
import mongoose from 'mongoose';

import Property from '../models/Property.js';
import PropertyMember from '../models/PropertyMember.js';
import Organization from '../models/Organization.js';

const propertyAccess = async (req, res, next) => {
    try {
        const propertyId = req.headers['x-property-id'];

        if (!propertyId) {
            return res.status(400).json({
                success: false,
                message: 'Property ID is required.',
            });
        }

        if (!mongoose.Types.ObjectId.isValid(propertyId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid property ID.',
            });
        }

        // Verify that the property exists and is active.
        const property = await Property.findOne({
            _id: propertyId,
            status: 'active',
        });

        if (!property) {
            return res.status(404).json({
                success: false,
                message: 'Property not found or inactive.',
            });
        }

        // Verify the organization is active.
        const organization = await Organization.findOne({
            _id: property.organization,
            status: 'active',
        });

        if (!organization) {
            return res.status(403).json({
                success: false,
                message: 'Organization is not active.',
            });
        }

        // Verify that the logged-in user belongs to this property.
        const membership = await PropertyMember.findOne({
            user: req.user._id,
            property: property._id,
            organization: property.organization,
            status: 'active',
        });

        if (!membership) {
            return res.status(403).json({
                success: false,
                message: 'You do not have access to this property.',
            });
        }

        // Attach verified context for controllers.
        req.property = property;
        req.propertyId = property._id;
        req.organization = organization;
        req.organizationId = organization._id;
        req.membership = membership;

        next();
    } catch (error) {
        console.error('Property authorization error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to verify property access.',
        });
    }
};

export default propertyAccess;
