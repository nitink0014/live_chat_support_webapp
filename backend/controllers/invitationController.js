
import crypto from 'crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import Invitation from '../models/Invitation.js';
import User from '../models/User.js';
import Property from '../models/Property.js';
import Organization from '../models/Organization.js';
import PropertyMember from '../models/PropertyMember.js';

import { sendInvitationEmail } from '../services/emailService.js';

// ==========================================
// CREATE INVITATION
// ==========================================

export const createInvitation = async (req, res) => {
    let invitation;

    try {
        const { email, role } = req.body;

        // Check permission
        if (!req.membership.permissions?.manageAgents) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to invite agents.',
            });
        }

        // Validate email
        if (!email || typeof email !== 'string') {
            return res.status(400).json({
                success: false,
                message: 'Email address is required.',
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailRegex.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email address.',
            });
        }

        // Validate role
        if (!['admin', 'agent'].includes(role)) {
            return res.status(400).json({
                success: false,
                message: 'Role must be admin or agent.',
            });
        }

        // Check frontend URL
        if (!process.env.FRONTEND_URL) {
            return res.status(500).json({
                success: false,
                message: 'Frontend URL is not configured.',
            });
        }

        // Check existing user membership
        const existingUser = await User.findOne({
            email: normalizedEmail,
        });

        if (existingUser) {
            const existingMembership = await PropertyMember.findOne({
                user: existingUser._id,
                property: req.propertyId,
                status: 'active',
            });

            if (existingMembership) {
                return res.status(409).json({
                    success: false,
                    message: 'This user is already a member of this property.',
                });
            }
        }

        // Check existing pending invitation
        const existingInvitation = await Invitation.findOne({
            email: normalizedEmail,
            property: req.propertyId,
            status: 'pending',
            expiresAt: { $gt: new Date() },
        });

        if (existingInvitation) {
            return res.status(409).json({
                success: false,
                message: 'A pending invitation already exists for this email.',
            });
        }

        // Mark expired invitations as expired
        await Invitation.updateMany(
            {
                email: normalizedEmail,
                property: req.propertyId,
                status: 'pending',
                expiresAt: { $lte: new Date() },
            },
            {
                $set: { status: 'expired' },
            }
        );

        // Get organization and property
        const organization = await Organization.findOne({
            _id: req.organizationId,
            status: 'active',
        });

        const property = await Property.findOne({
            _id: req.propertyId,
            organization: req.organizationId,
            status: 'active',
        });

        if (!organization || !property) {
            return res.status(404).json({
                success: false,
                message: 'Organization or property not found.',
            });
        }

        // Generate secure invitation token
        const invitationToken = crypto
            .randomBytes(32)
            .toString('hex');

        // Store only hashed token
        const tokenHash = crypto
            .createHash('sha256')
            .update(invitationToken)
            .digest('hex');

        // Invitation expires after 7 days
        const expiresAt = new Date(
            Date.now() + 7 * 24 * 60 * 60 * 1000
        );

        // Create invitation
        invitation = await Invitation.create({
            organization: req.organizationId,
            property: req.propertyId,
            invitedBy: req.user._id,
            email: normalizedEmail,
            role,
            tokenHash,
            status: 'pending',
            expiresAt,
        });

        // Generate acceptance URL
        const invitationUrl = new URL(
            '/accept-invitation',
            process.env.FRONTEND_URL
        );

        invitationUrl.searchParams.set(
            'token',
            invitationToken
        );

        // Send invitation email using Brevo
        try {
            await sendInvitationEmail({
                email: normalizedEmail,
                invitationUrl: invitationUrl.toString(),
                organizationName: organization.name,
                propertyName: property.name,
                role,
            });
        } catch (emailError) {
            console.error(
                'Invitation email error:',
                emailError.message
            );

            // Delete invitation if email delivery fails
            await Invitation.deleteOne({
                _id: invitation._id,
            });

            invitation = null;

            return res.status(502).json({
                success: false,
                message: 'Invitation email could not be sent. Please try again.',
            });
        }

        return res.status(201).json({
            success: true,
            message: 'Invitation created and email sent successfully.',
            invitation: {
                invitationId: invitation._id,
                email: invitation.email,
                role: invitation.role,
                status: invitation.status,
                expiresAt: invitation.expiresAt,

                // Development-only token
                ...(process.env.NODE_ENV === 'development' && {
                    invitationToken,
                }),
            },
        });

    } catch (error) {
        console.error('Create invitation error:', error);

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'A pending invitation already exists for this email and property.',
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Unable to create invitation.',
        });
    }
};


// ==========================================
// ACCEPT INVITATION AND REGISTER NEW USER
// ==========================================

export const acceptInvitation = async (req, res) => {
    const session = await mongoose.startSession();

    try {
        const {
            name,
            password,
            invitationToken,
        } = req.body;

        // Validate required fields
        if (!name || !password || !invitationToken) {
            return res.status(400).json({
                success: false,
                message: 'Name, password and invitation token are required.',
            });
        }

        // Validate name
        if (
            typeof name !== 'string' ||
            name.trim().length < 2 ||
            name.trim().length > 80
        ) {
            return res.status(400).json({
                success: false,
                message: 'Name must be between 2 and 80 characters.',
            });
        }

        // Validate password
        if (
            typeof password !== 'string' ||
            password.length < 8
        ) {
            return res.status(400).json({
                success: false,
                message: 'Password must contain at least 8 characters.',
            });
        }

        // Validate invitation token
        if (
            typeof invitationToken !== 'string' ||
            !/^[a-f0-9]{64}$/i.test(invitationToken)
        ) {
            return res.status(400).json({
                success: false,
                message: 'Invalid invitation token.',
            });
        }

        // Hash invitation token
        const tokenHash = crypto
            .createHash('sha256')
            .update(invitationToken)
            .digest('hex');

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 12);

        let newUser;
        let acceptedInvitation;

        // Use transaction
        await session.withTransaction(async () => {

            // Find valid invitation
            const invitation = await Invitation.findOne({
                tokenHash,
                status: 'pending',
                expiresAt: { $gt: new Date() },
            }).session(session);

            if (!invitation) {
                const error = new Error(
                    'Invitation is invalid, expired or already used.'
                );

                error.statusCode = 400;
                throw error;
            }

            // Check existing account
            const existingUser = await User.findOne({
                email: invitation.email,
            }).session(session);

            if (existingUser) {
                const error = new Error(
                    'An account already exists with this email. Please log in to accept the invitation.'
                );

                error.statusCode = 409;
                throw error;
            }

            // Verify organization
            const organization = await Organization.findOne({
                _id: invitation.organization,
                status: 'active',
            }).session(session);

            if (!organization) {
                const error = new Error(
                    'The organization is unavailable.'
                );

                error.statusCode = 400;
                throw error;
            }

            // Verify property
            const property = await Property.findOne({
                _id: invitation.property,
                organization: invitation.organization,
                status: 'active',
            }).session(session);

            if (!property) {
                const error = new Error(
                    'The invited property is unavailable.'
                );

                error.statusCode = 400;
                throw error;
            }

            // Create user
            [newUser] = await User.create(
                [{
                    name: name.trim(),
                    email: invitation.email,
                    password: hashedPassword,
                }],
                { session }
            );

            // Assign permissions
            const permissions = invitation.role === 'admin'
                ? {
                    manageAgents: true,
                    manageSettings: true,
                    manageWidget: true,
                    manageConversations: true,
                    viewReports: true,
                }
                : {
                    manageAgents: false,
                    manageSettings: false,
                    manageWidget: false,
                    manageConversations: true,
                    viewReports: false,
                };

            // Create property membership
            await PropertyMember.create(
                [{
                    user: newUser._id,
                    organization: invitation.organization,
                    property: invitation.property,
                    role: invitation.role,
                    permissions,
                    status: 'active',
                    joinedAt: new Date(),
                }],
                { session }
            );

            // Mark invitation as accepted
            const updateResult = await Invitation.updateOne(
                {
                    _id: invitation._id,
                    status: 'pending',
                    expiresAt: { $gt: new Date() },
                },
                {
                    $set: {
                        status: 'accepted',
                        acceptedAt: new Date(),
                    },
                },
                { session }
            );

            if (updateResult.modifiedCount !== 1) {
                const error = new Error(
                    'Invitation has already been used or expired.'
                );

                error.statusCode = 409;
                throw error;
            }

            acceptedInvitation = invitation;
        });

        return res.status(201).json({
            success: true,
            message: 'Invitation accepted. Your account has been created.',

            user: {
                userId: newUser._id,
                name: newUser.name,
                email: newUser.email,
            },

            membership: {
                organizationId: acceptedInvitation.organization,
                propertyId: acceptedInvitation.property,
                role: acceptedInvitation.role,
            },
        });

    } catch (error) {
        console.error('Accept invitation error:', error);

        if (error.statusCode) {
            return res.status(error.statusCode).json({
                success: false,
                message: error.message,
            });
        }

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'An account or membership already exists.',
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Unable to accept invitation.',
        });

    } finally {
        await session.endSession();
    }
};
