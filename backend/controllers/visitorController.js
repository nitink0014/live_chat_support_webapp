
import Visitor from '../models/Visitor.js';
import Widget from '../models/Widget.js';
import Property from '../models/Property.js';
import Organization from '../models/Organization.js';

import { isAllowedWidgetOrigin } from '../utils/widgetOrigin.js';

// ==========================================
// SHARED VALIDATION FOR PUBLIC WIDGET REQUESTS
// ==========================================

const getActiveWidgetContext = async (req) => {
    const { publicKey } = req.body;

    if (!publicKey || typeof publicKey !== 'string') {
        return {
            error: 'Widget public key is required.',
            status: 400,
        };
    }

    const widget = await Widget.findOne({
        publicKey: publicKey.trim(),
        isEnabled: true,
    });

    if (!widget) {
        return {
            error: 'Widget not found or disabled.',
            status: 404,
        };
    }

    // Reject inactive and deleted properties.
    const property = await Property.findOne({
        _id: widget.property,
        organization: widget.organization,
        status: 'active',
        isDeleted: { $ne: true },
    });

    if (!property) {
        return {
            error: 'Website property is inactive or deleted.',
            status: 404,
        };
    }

    const organization = await Organization.findOne({
        _id: widget.organization,
        status: 'active',
    });

    if (!organization) {
        return {
            error: 'Organization is unavailable.',
            status: 404,
        };
    }

    const isAllowed = isAllowedWidgetOrigin(
        req.get('origin'),
        property.allowedDomains
    );

    if (!isAllowed) {
        return {
            error: 'This website domain is not allowed to use the widget.',
            status: 403,
        };
    }

    return {
        widget,
        property,
        organization,
    };
};

// ==========================================
// 1. TRACK A NEW VISITOR OR UPDATE EXISTING
// ==========================================

export const trackVisitor = async (req, res) => {
    try {
        const {
            publicKey,
            visitorId,
            browserId,
            currentPage,
            referrer,
            browserName,
            browserVersion,
            operatingSystem,
            operatingSystemVersion,
            device,
        } = req.body;

        if (
            !visitorId ||
            typeof visitorId !== 'string' ||
            visitorId.trim().length > 150
        ) {
            return res.status(400).json({
                success: false,
                message: 'A valid visitor ID is required.',
            });
        }

        if (
            !browserId ||
            typeof browserId !== 'string' ||
            browserId.trim().length > 150
        ) {
            return res.status(400).json({
                success: false,
                message: 'A valid browser ID is required.',
            });
        }

        const context = await getActiveWidgetContext(req);

        if (context.error) {
            return res.status(context.status || 400).json({
                success: false,
                message: context.error,
            });
        }

        const { widget, property } = context;

        const validDevices = [
            'desktop',
            'mobile',
            'tablet',
            'unknown',
        ];

        const visitor = await Visitor.findOneAndUpdate(
            {
                organization: widget.organization,
                property: property._id,
                widget: widget._id,
                visitorId: visitorId.trim(),
            },
            {
                $set: {
                    organization: widget.organization,
                    property: property._id,
                    widget: widget._id,
                    browserId: browserId.trim(),
                    currentPage: currentPage || null,
                    referrer: referrer || null,
                    browserName: browserName || 'Unknown',
                    browserVersion: browserVersion || null,
                    operatingSystem: operatingSystem || 'Unknown',
                    operatingSystemVersion: operatingSystemVersion || null,
                    device: validDevices.includes(device)
                        ? device
                        : 'unknown',
                    userAgent: req.get('user-agent') || null,
                    ipAddress: req.ip || null,
                    isOnline: true,
                    lastSeen: new Date(),
                },
            },
            {
                new: true,
                upsert: true,
                runValidators: true,
                setDefaultsOnInsert: true,
            }
        );

        return res.status(200).json({
            success: true,
            message: 'Visitor tracked successfully.',
            visitor: {
                _id: visitor._id,
                visitorId: visitor.visitorId,
                name: visitor.name,
                email: visitor.email,
                currentPage: visitor.currentPage,
                device: visitor.device,
                isOnline: visitor.isOnline,
                lastSeen: visitor.lastSeen,
            },
        });

    } catch (error) {
        console.error('Track visitor error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to track visitor.',
        });
    }
};

// ==========================================
// 2. SAVE VISITOR NAME AND EMAIL
// ==========================================

export const identifyVisitor = async (req, res) => {
    try {
        const {
            publicKey,
            visitorId,
            name,
            email,
        } = req.body;

        if (
            !visitorId ||
            typeof visitorId !== 'string' ||
            !visitorId.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: 'Visitor ID is required.',
            });
        }

        if (
            !name ||
            typeof name !== 'string' ||
            name.trim().length < 2 ||
            name.trim().length > 80
        ) {
            return res.status(400).json({
                success: false,
                message: 'Name must be between 2 and 80 characters.',
            });
        }

        if (
            email !== undefined &&
            email !== null &&
            (
                typeof email !== 'string' ||
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
            )
        ) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email address.',
            });
        }

        const context = await getActiveWidgetContext(req);

        if (context.error) {
            return res.status(context.status || 400).json({
                success: false,
                message: context.error,
            });
        }

        const { widget, property } = context;

        const visitor = await Visitor.findOneAndUpdate(
            {
                organization: widget.organization,
                property: property._id,
                widget: widget._id,
                visitorId: visitorId.trim(),
            },
            {
                $set: {
                    name: name.trim(),
                    email: email
                        ? email.trim().toLowerCase()
                        : null,
                    lastSeen: new Date(),
                },
            },
            {
                new: true,
                runValidators: true,
            }
        );

        if (!visitor) {
            return res.status(404).json({
                success: false,
                message: 'Visitor not found. Track the visitor first.',
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Visitor information updated successfully.',
            visitor: {
                _id: visitor._id,
                visitorId: visitor.visitorId,
                name: visitor.name,
                email: visitor.email,
            },
        });

    } catch (error) {
        console.error('Identify visitor error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to update visitor information.',
        });
    }
};

// ==========================================
// 3. GET ALL VISITORS FOR SELECTED PROPERTY
// ==========================================

export const getVisitors = async (req, res) => {
    try {
        if (!req.membership.permissions.manageConversations) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to view visitors.',
            });
        }

        const visitors = await Visitor.find({
            organization: req.organizationId,
            property: req.propertyId,
        })
            .select('-ipAddress')
            .sort({ lastSeen: -1 });

        return res.status(200).json({
            success: true,
            count: visitors.length,
            visitors,
        });

    } catch (error) {
        console.error('Get visitors error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to retrieve visitors.',
        });
    }
};

// ==========================================
// 4. GET DETAILS OF ONE VISITOR
// ==========================================

export const getVisitorDetails = async (req, res) => {
    try {
        if (!req.membership.permissions.manageConversations) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to view visitor details.',
            });
        }

        const { visitorId } = req.params;

        const visitor = await Visitor.findOne({
            _id: visitorId,
            organization: req.organizationId,
            property: req.propertyId,
        }).select('-ipAddress');

        if (!visitor) {
            return res.status(404).json({
                success: false,
                message: 'Visitor not found.',
            });
        }

        return res.status(200).json({
            success: true,
            visitor,
        });

    } catch (error) {
        console.error('Get visitor details error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to retrieve visitor details.',
        });
    }
};
