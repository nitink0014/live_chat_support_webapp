
import mongoose from 'mongoose';

import PropertyMember from '../models/PropertyMember.js';
import Property from '../models/Property.js';
import Organization from '../models/Organization.js';
import Widget from '../models/Widget.js';
import Visitor from '../models/Visitor.js';
import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';

import {
    disconnectPropertySockets,
} from '../sockets/socketServer.js';

// ==========================================
// GET MY PROPERTIES
// ==========================================

export const getMyProperties = async (req, res) => {
    try {
        const memberships = await PropertyMember.find({
            user: req.user._id,
            status: 'active',
        })
            .populate({
                path: 'organization',
                select: 'name slug status',
            })
            .populate({
                path: 'property',
                select: 'name websiteUrl allowedDomains status timezone organization isDeleted',
            })
            .sort({ createdAt: -1 });

        const properties = memberships
            .filter(
                (membership) =>
                    membership.property &&
                    membership.organization &&
                    !membership.property.isDeleted
            )
            .map((membership) => ({
                propertyId: membership.property._id,
                propertyName: membership.property.name,
                websiteUrl: membership.property.websiteUrl,
                allowedDomains: membership.property.allowedDomains,
                propertyStatus: membership.property.status,
                timezone: membership.property.timezone,

                organizationId: membership.organization._id,
                organizationName: membership.organization.name,
                organizationSlug: membership.organization.slug,

                role: membership.role,
                permissions: membership.permissions,
            }));

        return res.status(200).json({
            success: true,
            count: properties.length,
            properties,
        });
    } catch (error) {
        console.error('Get my properties error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to retrieve your properties.',
        });
    }
};


// ==========================================
// CREATE PROPERTY
// ==========================================

export const createProperty = async (req, res) => {
    try {
        const { organizationId } = req.params;
        const { name, websiteUrl, timezone } = req.body;

        if (!mongoose.Types.ObjectId.isValid(organizationId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid organization ID.',
            });
        }

        if (
            typeof name !== 'string' ||
            typeof websiteUrl !== 'string' ||
            !name.trim() ||
            !websiteUrl.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: 'Property name and website URL are required.',
            });
        }

        if (name.trim().length < 2 || name.trim().length > 100) {
            return res.status(400).json({
                success: false,
                message: 'Property name must be between 2 and 100 characters.',
            });
        }

        let parsedUrl;

        try {
            parsedUrl = new URL(websiteUrl.trim());

            if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
                throw new Error('Invalid protocol');
            }

            if (parsedUrl.username || parsedUrl.password) {
                throw new Error('Credentials are not allowed in website URLs.');
            }
        } catch {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid website URL.',
            });
        }

        const organization = await Organization.findOne({
            _id: organizationId,
            status: 'active',
        });

        if (!organization) {
            return res.status(404).json({
                success: false,
                message: 'Organization not found or inactive.',
            });
        }

        // Organization owner can create the first property
        // and additional properties without needing an existing membership.
        const isOrganizationOwner =
            String(organization.owner) === String(req.user._id);

        // Non-owner users must have an active admin membership.
        const membership = isOrganizationOwner
            ? null
            : await PropertyMember.findOne({
                  user: req.user._id,
                  organization: organization._id,
                  role: 'admin',
                  status: 'active',
              });

        if (!isOrganizationOwner && !membership) {
            return res.status(403).json({
                success: false,
                message: 'Only the organization owner or an active property admin can create properties.',
            });
        }

        const normalizedWebsiteUrl = parsedUrl.origin;
        const hostname = parsedUrl.host.toLowerCase();

        // Create property
        const property = await Property.create({
            organization: organization._id,
            name: name.trim(),
            websiteUrl: normalizedWebsiteUrl,
            allowedDomains: [hostname],
            timezone: timezone || 'UTC',
        });

        try {
            // Create admin membership for the property creator.
            await PropertyMember.create({
                user: req.user._id,
                organization: organization._id,
                property: property._id,
                role: 'admin',
                permissions: {
                    manageAgents: true,
                    manageSettings: true,
                    manageWidget: true,
                    manageConversations: true,
                    viewReports: true,
                },
                status: 'active',
            });
        } catch (membershipError) {
            // Avoid leaving an inaccessible property behind.
            await Property.deleteOne({
                _id: property._id,
            });

            throw membershipError;
        }

        return res.status(201).json({
            success: true,
            message: 'Property created successfully.',
            property: {
                propertyId: property._id,
                propertyName: property.name,
                websiteUrl: property.websiteUrl,
                allowedDomains: property.allowedDomains,
                timezone: property.timezone,
            },
        });

    } catch (error) {
        console.error('Create property error:', error);

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'A membership for this user and property already exists.',
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Unable to create property.',
        });
    }
};

// ==========================================
// UPDATE PROPERTY
// ==========================================

export const updateProperty = async (req, res) => {
    try {
        const { propertyId } = req.params;

        const {
            name,
            websiteUrl,
            timezone,
            allowedDomains,
        } = req.body;

        if (
            !req.propertyId ||
            propertyId !== req.propertyId.toString()
        ) {
            return res.status(403).json({
                success: false,
                message: 'Property access mismatch.',
            });
        }

        if (!req.membership.permissions?.manageSettings) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to update this property.',
            });
        }

        const updates = {};

        if (name !== undefined) {
            if (
                typeof name !== 'string' ||
                name.trim().length < 2 ||
                name.trim().length > 100
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Property name must be between 2 and 100 characters.',
                });
            }

            updates.name = name.trim();
        }

        if (websiteUrl !== undefined) {
            let parsedUrl;

            try {
                if (typeof websiteUrl !== 'string') {
                    throw new Error('Invalid URL');
                }

                parsedUrl = new URL(websiteUrl);

                if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
                    throw new Error('Invalid protocol');
                }
            } catch {
                return res.status(400).json({
                    success: false,
                    message: 'Please provide a valid website URL.',
                });
            }

            updates.websiteUrl = parsedUrl.origin;
        }

        if (timezone !== undefined) {
            if (typeof timezone !== 'string') {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid timezone.',
                });
            }

            try {
                Intl.DateTimeFormat(undefined, {
                    timeZone: timezone,
                });
            } catch {
                return res.status(400).json({
                    success: false,
                    message: 'Please provide a valid timezone.',
                });
            }

            updates.timezone = timezone;
        }

        if (allowedDomains !== undefined) {
            if (
                !Array.isArray(allowedDomains) ||
                allowedDomains.length === 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'At least one allowed domain is required.',
                });
            }

            const normalizedDomains = [];

            for (const domain of allowedDomains) {
                if (
                    typeof domain !== 'string' ||
                    !domain.trim()
                ) {
                    return res.status(400).json({
                        success: false,
                        message: 'Every allowed domain must be a non-empty string.',
                    });
                }

                try {
                    const value = domain.trim();

                    const parsedDomain = new URL(
                        value.includes('://')
                            ? value
                            : `https://${value}`
                    );

                    if (
                        !['http:', 'https:'].includes(parsedDomain.protocol) ||
                        parsedDomain.username ||
                        parsedDomain.password ||
                        parsedDomain.pathname !== '/' ||
                        parsedDomain.search ||
                        parsedDomain.hash
                    ) {
                        throw new Error('Invalid domain');
                    }

                    normalizedDomains.push(
                        parsedDomain.host.toLowerCase()
                    );
                } catch {
                    return res.status(400).json({
                        success: false,
                        message: `Invalid allowed domain: ${domain}`,
                    });
                }
            }

            updates.allowedDomains = [...new Set(normalizedDomains)];
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Provide at least one field to update.',
            });
        }

        const property = await Property.findOneAndUpdate(
            {
                _id: req.propertyId,
                organization: req.organizationId,
                isDeleted: { $ne: true },
            },
            {
                $set: updates,
            },
            {
                new: true,
                runValidators: true,
            }
        );

        if (!property) {
            return res.status(404).json({
                success: false,
                message: 'Property not found.',
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Property updated successfully.',
            property: {
                propertyId: property._id,
                propertyName: property.name,
                websiteUrl: property.websiteUrl,
                allowedDomains: property.allowedDomains,
                timezone: property.timezone,
            },
        });
    } catch (error) {
        console.error('Update property error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to update property.',
        });
    }
};

// ==========================================
// ACTIVATE / DEACTIVATE PROPERTY
// ==========================================

export const updatePropertyStatus = async (req, res) => {
    try {
        const { propertyId } = req.params;
        const { status } = req.body;

        if (
            !req.propertyId ||
            propertyId !== req.propertyId.toString()
        ) {
            return res.status(403).json({
                success: false,
                message: 'Property access mismatch.',
            });
        }

        if (!req.membership.permissions?.manageSettings) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to update property status.',
            });
        }

        if (!['active', 'inactive'].includes(status)) {
            return res.status(400).json({
                success: false,
                message: 'Status must be either active or inactive.',
            });
        }

        const property = await Property.findOneAndUpdate(
            {
                _id: req.propertyId,
                organization: req.organizationId,
                isDeleted: { $ne: true },
            },
            {
                $set: { status },
            },
            {
                new: true,
                runValidators: true,
            }
        );

        if (!property) {
            return res.status(404).json({
                success: false,
                message: 'Property not found.',
            });
        }

        return res.status(200).json({
            success: true,
            message: `Property ${status} successfully.`,
            property: {
                propertyId: property._id,
                propertyName: property.name,
                status: property.status,
            },
        });
    } catch (error) {
        console.error('Update property status error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to update property status.',
        });
    }
};

// ==========================================
// PERMANENTLY DELETE PROPERTY
// ==========================================

export const deleteProperty = async (req, res) => {
    let session;

    let deletedOrganizationId = null;
    let deletedPropertyId = null;

    try {
        const { propertyId } = req.params;

        // 1. Validate property access.
        if (
            !req.propertyId ||
            propertyId !== req.propertyId.toString()
        ) {
            return res.status(403).json({
                success: false,
                message: 'Property access mismatch.',
            });
        }

        // 2. Only property admins can permanently delete.
        if (req.membership?.role !== 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Only a property admin can permanently delete this website.',
            });
        }

        if (!mongoose.Types.ObjectId.isValid(propertyId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid property ID.',
            });
        }

        const organizationId = req.organizationId;

        if (!organizationId) {
            return res.status(400).json({
                success: false,
                message: 'Organization information is missing.',
            });
        }

        session = await mongoose.startSession();

        await session.withTransaction(async () => {

            // 3. Find property.
            const property = await Property.findOne({
                _id: propertyId,
                organization: organizationId,
                isDeleted: { $ne: true },
            }).session(session);

            if (!property) {
                throw new Error('PROPERTY_NOT_FOUND');
            }

            const propertyObjectId = property._id;
            const organizationObjectId = property.organization;

            deletedOrganizationId = organizationObjectId;
            deletedPropertyId = propertyObjectId;

            // 4. Find all conversations belonging to this property.
            const conversations = await Conversation.find({
                organization: organizationObjectId,
                property: propertyObjectId,
            })
                .select('_id')
                .session(session);

            const conversationIds = conversations.map(
                (conversation) => conversation._id
            );

            // 5. Delete messages belonging to those conversations.
            if (conversationIds.length > 0) {
                await Message.deleteMany({
                    conversation: { $in: conversationIds },
                    organization: organizationObjectId,
                    property: propertyObjectId,
                }).session(session);
            }

            // 6. Delete conversations.
            await Conversation.deleteMany({
                organization: organizationObjectId,
                property: propertyObjectId,
            }).session(session);

            // 7. Delete visitors.
            await Visitor.deleteMany({
                organization: organizationObjectId,
                property: propertyObjectId,
            }).session(session);

            // 8. Delete widgets.
            await Widget.deleteMany({
                organization: organizationObjectId,
                property: propertyObjectId,
            }).session(session);

            // 9. Delete property memberships.
            // User accounts remain untouched.
            await PropertyMember.deleteMany({
                organization: organizationObjectId,
                property: propertyObjectId,
            }).session(session);

            // 10. Delete the property.
            await Property.deleteOne({
                _id: propertyObjectId,
                organization: organizationObjectId,
            }).session(session);
        }, {
            readConcern: { level: 'snapshot' },
            writeConcern: { w: 'majority' },
        });

        // 11. Disconnect property sockets after successful deletion.
        try {
            await disconnectPropertySockets(
                deletedOrganizationId,
                deletedPropertyId
            );
        } catch (socketError) {
            console.error(
                'Property deleted, but socket disconnection failed:',
                socketError
            );
        }

        return res.status(200).json({
            success: true,
            message: 'Website and all associated data permanently deleted.',
            deleted: {
                property: true,
                widgets: true,
                visitors: true,
                conversations: true,
                messages: true,
                propertyMemberships: true,
                agentAccounts: false,
                organization: false,
            },
        });

    } catch (error) {
        console.error('Permanent property deletion error:', error);

        if (error.message === 'PROPERTY_NOT_FOUND') {
            return res.status(404).json({
                success: false,
                message: 'Property not found or already deleted.',
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Unable to permanently delete this website.',
        });

    } finally {
        if (session) {
            await session.endSession();
        }
    }
};
