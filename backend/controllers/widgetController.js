
import crypto from 'crypto';

import Widget from '../models/Widget.js';
import Property from '../models/Property.js';

import { isAllowedWidgetOrigin } from '../utils/widgetOrigin.js';

// ==========================================
// CREATE A WIDGET FOR A PROPERTY
// ==========================================

export const createWidget = async (req, res) => {
    try {
        const { name } = req.body;
        const property = req.property;

        if (property.isDeleted || property.status !== 'active') {
            return res.status(403).json({
                success: false,
                message: 'Cannot create a widget for an inactive or deleted website.',
            });
        }

        if (!req.membership.permissions.manageWidget) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to manage widgets.',
            });
        }

        const existingWidget = await Widget.findOne({
            organization: req.organizationId,
            property: property._id,
        });

        if (existingWidget) {
            return res.status(409).json({
                success: false,
                message: 'A widget already exists for this property.',
            });
        }

        const publicKey = `cs_${crypto.randomBytes(24).toString('hex')}`;

        const widget = await Widget.create({
            organization: req.organizationId,
            property: property._id,
            publicKey,
            name: name?.trim() || 'Live Chat Widget',
        });

        return res.status(201).json({
            success: true,
            message: 'Widget created successfully.',
            widget,
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'A widget already exists for this property.',
            });
        }

        console.error('Create widget error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to create widget.',
        });
    }
};


// ==========================================
// GET WIDGET FOR SELECTED PROPERTY
// ==========================================

export const getWidget = async (req, res) => {
    try {
        if (req.property.isDeleted) {
            return res.status(404).json({
                success: false,
                message: 'Property has been deleted.',
            });
        }

        const widget = await Widget.findOne({
            organization: req.organizationId,
            property: req.propertyId,
        });

        if (!widget) {
            return res.status(404).json({
                success: false,
                message: 'No widget found for this property.',
            });
        }

        return res.status(200).json({
            success: true,
            widget,
        });
    } catch (error) {
        console.error('Get widget error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to retrieve widget.',
        });
    }
};


// ==========================================
// UPDATE WIDGET SETTINGS
// ==========================================

export const updateWidget = async (req, res) => {
    try {
        const { name, appearance } = req.body;

        if (req.property.isDeleted || req.property.status !== 'active') {
            return res.status(403).json({
                success: false,
                message: 'Cannot update a widget for an inactive or deleted website.',
            });
        }

        if (!req.membership.permissions.manageWidget) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to manage widgets.',
            });
        }

        const widget = await Widget.findOne({
            organization: req.organizationId,
            property: req.propertyId,
        });

        if (!widget) {
            return res.status(404).json({
                success: false,
                message: 'Widget not found.',
            });
        }

        if (name !== undefined) {
            if (
                typeof name !== 'string' ||
                !name.trim() ||
                name.trim().length > 100
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Widget name must be between 1 and 100 characters.',
                });
            }

            widget.name = name.trim();
        }

        if (appearance !== undefined) {
            if (
                !appearance ||
                typeof appearance !== 'object' ||
                Array.isArray(appearance)
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Appearance must be a valid object.',
                });
            }

            const allowedFields = [
                'primaryColor',
                'position',
                'welcomeMessage',
            ];

            const invalidField = Object.keys(appearance).find(
                (field) => !allowedFields.includes(field)
            );

            if (invalidField) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid appearance field: ${invalidField}`,
                });
            }

            if (
                appearance.primaryColor !== undefined &&
                (
                    typeof appearance.primaryColor !== 'string' ||
                    !/^#[0-9A-Fa-f]{6}$/.test(appearance.primaryColor)
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Primary color must be a valid HEX color.',
                });
            }

            if (
                appearance.position !== undefined &&
                !['bottom-right', 'bottom-left'].includes(appearance.position)
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid widget position.',
                });
            }

            if (
                appearance.welcomeMessage !== undefined &&
                (
                    typeof appearance.welcomeMessage !== 'string' ||
                    appearance.welcomeMessage.length > 300
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Welcome message cannot exceed 300 characters.',
                });
            }

            Object.assign(widget.appearance, appearance);
        }

        await widget.save();

        return res.status(200).json({
            success: true,
            message: 'Widget settings updated successfully.',
            widget,
        });
    } catch (error) {
        console.error('Update widget error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to update widget settings.',
        });
    }
};


// ==========================================
// ENABLE / DISABLE WIDGET
// ==========================================

export const updateWidgetStatus = async (req, res) => {
    try {
        const { isEnabled } = req.body;

        if (req.property.isDeleted) {
            return res.status(403).json({
                success: false,
                message: 'Cannot change the status of a deleted website widget.',
            });
        }

        if (typeof isEnabled !== 'boolean') {
            return res.status(400).json({
                success: false,
                message: 'isEnabled must be true or false.',
            });
        }

        if (isEnabled && req.property.status !== 'active') {
            return res.status(403).json({
                success: false,
                message: 'Activate the website before enabling its widget.',
            });
        }

        if (!req.membership.permissions.manageWidget) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to manage widgets.',
            });
        }

        const widget = await Widget.findOne({
            organization: req.organizationId,
            property: req.propertyId,
        });

        if (!widget) {
            return res.status(404).json({
                success: false,
                message: 'Widget not found.',
            });
        }

        widget.isEnabled = isEnabled;
        await widget.save();

        return res.status(200).json({
            success: true,
            message: `Widget ${isEnabled ? 'enabled' : 'disabled'} successfully.`,
            widget,
        });
    } catch (error) {
        console.error('Update widget status error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to update widget status.',
        });
    }
};


// ==========================================
// PUBLIC: GET WIDGET CONFIGURATION
// ==========================================

export const getPublicWidget = async (req, res) => {
    try {
        const { publicKey } = req.params;

        if (!publicKey || typeof publicKey !== 'string') {
            return res.status(400).json({
                success: false,
                message: 'Widget public key is required.',
            });
        }

        const widget = await Widget.findOne({
            publicKey: publicKey.trim(),
            isEnabled: true,
        }).lean();

        if (!widget) {
            return res.status(404).json({
                success: false,
                message: 'Widget not found or disabled.',
            });
        }

        const property = await Property.findOne({
            _id: widget.property,
            organization: widget.organization,
            status: 'active',
            isDeleted: { $ne: true },
        }).lean();

        if (!property) {
            return res.status(404).json({
                success: false,
                message: 'Website property is inactive or deleted.',
            });
        }

        const isAllowed = isAllowedWidgetOrigin(
            req.get('origin'),
            property.allowedDomains
        );

        if (!isAllowed) {
            return res.status(403).json({
                success: false,
                message: 'This website domain is not allowed to use the widget.',
            });
        }

        return res.status(200).json({
            success: true,
            widget: {
                publicKey: widget.publicKey,
                name: widget.name,
                appearance: widget.appearance,
            },
        });
    } catch (error) {
        console.error('Get public widget error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to retrieve widget configuration.',
        });
    }
};
