
import mongoose from 'mongoose';

import Property from '../models/Property.js';
import PropertyMember from '../models/PropertyMember.js';
import Organization from '../models/Organization.js';

const propertyManagement = async (req, res, next) => {
    try {
        const { propertyId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(propertyId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid property ID.',
            });
        }

        // Find property without checking its active/inactive status
        const property = await Property.findById(propertyId);

        if (!property) {
            return res.status(404).json({
                success: false,
                message: 'Property not found.',
            });
        }

        // Verify organization is active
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

        // Verify logged-in user has active membership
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

        // Attach verified data to request
        req.property = property;
        req.propertyId = property._id;
        req.organization = organization;
        req.organizationId = organization._id;
        req.membership = membership;

        next();
    } catch (error) {
        console.error('Property management authorization error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to verify property management access.',
        });
    }
};

export default propertyManagement;
