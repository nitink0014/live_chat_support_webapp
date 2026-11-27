
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../models/User.js';
import Property from '../models/Property.js';
import PropertyMember from '../models/PropertyMember.js';
import { disconnectAgentSockets } from '../sockets/socketServer.js';
// ==========================================
// GET ALL MEMBERS OF SELECTED PROPERTY
// ==========================================

export const getPropertyAgents = async (req, res) => {
    try {
        const members = await PropertyMember.find({
            organization: req.organizationId,
            property: req.propertyId,
        })
            .populate({
                path: 'user',
                select: 'name email status mustChangePassword',
            })
            .sort({ joinedAt: -1 });

        const agents = members
            .filter((member) => member.user)
            .map((member) => ({
                membershipId: member._id,
                userId: member.user._id,
                name: member.user.name,
                email: member.user.email,
                accountStatus: member.user.status,
                role: member.role,
                membershipStatus: member.status,
                joinedAt: member.joinedAt,
            }));

        return res.status(200).json({
            success: true,
            count: agents.length,
            agents,
        });
    } catch (error) {
        console.error('Get property agents error:', error);

        return res.status(500).json({
            success: false,
            message: 'Failed to retrieve property agents.',
        });
    }
};


// ==========================================
// CREATE AGENT ACCOUNT
// ADMIN ONLY
// ==========================================

export const createAgent = async (req, res) => {
    let session;

    try {
        if (req.membership?.permissions?.manageAgents !== true) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to create agents.',
            });
        }

        const { name, email, password } = req.body || {};

        if (
            typeof name !== 'string' ||
            typeof email !== 'string' ||
            typeof password !== 'string'
        ) {
            return res.status(400).json({
                success: false,
                message: 'Name, email and password are required.',
            });
        }

        const normalizedName = name.trim();
        const normalizedEmail = email.trim().toLowerCase();

        if (normalizedName.length < 2 || normalizedName.length > 80) {
            return res.status(400).json({
                success: false,
                message: 'Name must be between 2 and 80 characters.',
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: 'Please enter a valid email address.',
            });
        }

        if (password.length < 8 || password.length > 128) {
            return res.status(400).json({
                success: false,
                message: 'Password must contain between 8 and 128 characters.',
            });
        }

        if (!req.organizationId || !req.propertyId) {
            return res.status(400).json({
                success: false,
                message: 'Organization or property context is missing.',
            });
        }

        const existingUser = await User.findOne({
            email: normalizedEmail,
        });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: 'An account with this email already exists.',
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        session = await mongoose.startSession();

        let createdUser;
        let createdMembership;

        await session.withTransaction(async () => {
            const [user] = await User.create(
                [{
                    name: normalizedName,
                    email: normalizedEmail,
                    password: hashedPassword,
                    mustChangePassword: true,
                    status: 'active',
                }],
                { session }
            );

            const [membership] = await PropertyMember.create(
                [{
                    user: user._id,
                    organization: req.organizationId,
                    property: req.propertyId,
                    role: 'agent',
                    status: 'active',
                    permissions: {
                        manageAgents: false,
                        manageSettings: false,
                        manageWidget: false,
                        manageConversations: true,
                        viewReports: false,
                    },
                }],
                { session }
            );

            createdUser = user;
            createdMembership = membership;
        });

        return res.status(201).json({
            success: true,
            message: 'Agent account created successfully.',
            agent: {
                userId: createdUser._id,
                membershipId: createdMembership._id,
                name: createdUser.name,
                email: createdUser.email,
                role: createdMembership.role,
                membershipStatus: createdMembership.status,
                mustChangePassword: true,
            },
        });

    } catch (error) {
        console.error('Create agent error:', error);

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'An account with this email already exists.',
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Unable to create agent account.',
        });
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};


// ==========================================


// ==========================================
// UPDATE MEMBER ROLE
// ==========================================

export const updateMemberRole = async (req, res) => {
    try {
        if (req.membership.permissions?.manageAgents !== true) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to manage agents.',
            });
        }

        const { membershipId } = req.params;
        const { role } = req.body;

        if (!mongoose.Types.ObjectId.isValid(membershipId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid membership ID.',
            });
        }

        if (!['admin', 'agent'].includes(role)) {
            return res.status(400).json({
                success: false,
                message: 'Role must be either admin or agent.',
            });
        }

        const targetMember = await PropertyMember.findOne({
            _id: membershipId,
            organization: req.organizationId,
            property: req.propertyId,
            status: 'active',
        });

        if (!targetMember) {
            return res.status(404).json({
                success: false,
                message: 'Property member not found.',
            });
        }

        if (targetMember.user.toString() === req.user._id.toString()) {
            return res.status(400).json({
                success: false,
                message: 'You cannot change your own role.',
            });
        }

        if (targetMember.role === 'admin' && role === 'agent') {
            const adminCount = await PropertyMember.countDocuments({
                organization: req.organizationId,
                property: req.propertyId,
                role: 'admin',
                status: 'active',
            });

            if (adminCount <= 1) {
                return res.status(400).json({
                    success: false,
                    message: 'Cannot remove the last admin from this property.',
                });
            }
        }

        const permissions = role === 'admin'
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

        targetMember.role = role;
        targetMember.permissions = permissions;

        await targetMember.save();

        return res.status(200).json({
            success: true,
            message: 'Member role updated successfully.',
            membership: {
                membershipId: targetMember._id,
                role: targetMember.role,
                permissions: targetMember.permissions,
            },
        });
    } catch (error) {
        console.error('Update member role error:', error);

        return res.status(500).json({
            success: false,
            message: 'Failed to update member role.',
        });
    }
};


// ==========================================
// ACTIVATE OR DEACTIVATE MEMBER
// ==========================================
// ==========================================
// GLOBALLY ACTIVATE OR DEACTIVATE MEMBER
// ==========================================

export const updateMemberStatus = async (req, res) => {
    let session;
    let affectedUserId = null;

    try {
        if (req.membership?.permissions?.manageAgents !== true) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to manage agents.',
            });
        }

        const { membershipId } = req.params;
        const { status } = req.body || {};

        if (!mongoose.Types.ObjectId.isValid(membershipId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid membership ID.',
            });
        }

        if (!['active', 'inactive'].includes(status)) {
            return res.status(400).json({
                success: false,
                message: 'Status must be active or inactive.',
            });
        }

        session = await mongoose.startSession();

        let responseData;

        await session.withTransaction(async () => {
            const targetMember = await PropertyMember.findOne({
                _id: membershipId,
                organization: req.organizationId,
                property: req.propertyId,
            }).session(session);

            if (!targetMember) {
                const error = new Error('Property member not found.');
                error.statusCode = 404;
                throw error;
            }

            if (
                targetMember.user.toString() ===
                req.user._id.toString()
            ) {
                const error = new Error(
                    'You cannot change your own account status.'
                );
                error.statusCode = 400;
                throw error;
            }

            const targetUser = await User.findById(
                targetMember.user
            ).session(session);

            if (!targetUser) {
                const error = new Error('User account not found.');
                error.statusCode = 404;
                throw error;
            }

            affectedUserId = targetUser._id.toString();

            // A deleted account cannot be reactivated.
            if (
                status === 'active' &&
                targetUser.status === 'deleted'
            ) {
                const error = new Error(
                    'This account has been deleted and cannot be reactivated.'
                );
                error.statusCode = 400;
                throw error;
            }

            // Protect all properties where this user is an admin.
            if (
                status === 'inactive' &&
                targetUser.status === 'active'
            ) {
                const adminMemberships = await PropertyMember.find({
                    user: targetUser._id,
                    role: 'admin',
                    status: 'active',
                }).session(session);

                for (const adminMembership of adminMemberships) {
                    const otherActiveAdmins =
                        await PropertyMember.countDocuments({
                            organization: adminMembership.organization,
                            property: adminMembership.property,
                            role: 'admin',
                            status: 'active',
                            user: { $ne: targetUser._id },
                        }).session(session);

                    if (otherActiveAdmins < 1) {
                        const error = new Error(
                            'This user is the last active admin of a property. Assign another admin before deactivating this account.'
                        );

                        error.statusCode = 400;
                        throw error;
                    }
                }
            }

            if (status === 'inactive') {
                // Suspend the global user account.
                await User.updateOne(
                    { _id: targetUser._id },
                    {
                        $set: {
                            status: 'suspended',
                        },
                    },
                    { session }
                );

                // Deactivate every membership across all properties
                // and organizations.
                await PropertyMember.updateMany(
                    { user: targetUser._id },
                    {
                        $set: {
                            status: 'inactive',
                        },
                    },
                    { session }
                );

                responseData = {
                    success: true,
                    message:
                        'Account deactivated globally. Access to all properties has been blocked.',
                    accountStatus: 'suspended',
                    membershipStatus: 'inactive',
                };
            } else {
                // Reactivate the global account.
                await User.updateOne(
                    { _id: targetUser._id },
                    {
                        $set: {
                            status: 'active',
                        },
                    },
                    { session }
                );

                // Reactivate ONLY the selected membership.
                await PropertyMember.updateOne(
                    { _id: targetMember._id },
                    {
                        $set: {
                            status: 'active',
                        },
                    },
                    { session }
                );

                responseData = {
                    success: true,
                    message:
                        'Account reactivated. Access is restored only for the selected property.',
                    accountStatus: 'active',
                    membershipStatus: 'active',
                };
            }
        });

        // Disconnect all active sockets after the database transaction
        // successfully commits.
        if (status === 'inactive' && affectedUserId) {
            disconnectAgentSockets(affectedUserId);
        }

        return res.status(200).json(responseData);

    } catch (error) {
        console.error('Update member status error:', error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message:
                error.statusCode
                    ? error.message
                    : 'Failed to update member status.',
        });

    } finally {
        if (session) {
            await session.endSession();
        }
    }
};
// ==========================================
// GET AGENT PROPERTY ASSIGNMENTS
// ==========================================

export const getAgentProperties = async (req, res) => {
    try {
        if (req.membership.permissions?.manageAgents !== true) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to manage agents.',
            });
        }

        const { userId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid agent ID.',
            });
        }

        const adminMemberships = await PropertyMember.find({
            user: req.user._id,
            organization: req.organizationId,
            role: 'admin',
            status: 'active',
            'permissions.manageAgents': true,
        }).select('property');

        const manageablePropertyIds = adminMemberships.map(
            (membership) => membership.property
        );

        const agentMembership = await PropertyMember.findOne({
            user: userId,
            organization: req.organizationId,
            role: 'agent',
        });

        if (!agentMembership) {
            return res.status(404).json({
                success: false,
                message: 'Agent not found in this organization.',
            });
        }

        const memberships = await PropertyMember.find({
            user: userId,
            organization: req.organizationId,
            property: { $in: manageablePropertyIds },
            role: 'agent',
            status: 'active',
        }).select('property');

        return res.status(200).json({
            success: true,
            assignedPropertyIds: memberships.map(
                (membership) => membership.property.toString()
            ),
        });
    } catch (error) {
        console.error('Get agent properties error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to retrieve agent property assignments.',
        });
    }
};


// ==========================================
// SYNCHRONIZE AGENT PROPERTY ASSIGNMENTS
// ==========================================

export const assignAgentProperties = async (req, res) => {
    try {
        if (req.membership.permissions?.manageAgents !== true) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to manage agents.',
            });
        }

        const { userId } = req.params;
        const { propertyIds } = req.body;

        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid agent ID.',
            });
        }

        if (!Array.isArray(propertyIds)) {
            return res.status(400).json({
                success: false,
                message: 'Property IDs must be an array.',
            });
        }

        if (propertyIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
            return res.status(400).json({
                success: false,
                message: 'One or more property IDs are invalid.',
            });
        }

        const selectedIds = [
            ...new Set(propertyIds.map((id) => id.toString())),
        ];

        const adminMemberships = await PropertyMember.find({
            user: req.user._id,
            organization: req.organizationId,
            role: 'admin',
            status: 'active',
            'permissions.manageAgents': true,
        }).select('property');

        const manageableIds = adminMemberships.map(
            (membership) => membership.property.toString()
        );

        if (selectedIds.some((id) => !manageableIds.includes(id))) {
            return res.status(403).json({
                success: false,
                message: 'You cannot manage one or more selected properties.',
            });
        }

        const agentMembership = await PropertyMember.findOne({
            user: userId,
            organization: req.organizationId,
            role: 'agent',
        });

        if (!agentMembership) {
            return res.status(404).json({
                success: false,
                message: 'Agent not found in this organization.',
            });
        }

        const selectedProperties = await Property.find({
            _id: { $in: selectedIds },
            organization: req.organizationId,
            status: 'active',
        });

        if (selectedProperties.length !== selectedIds.length) {
            return res.status(400).json({
                success: false,
                message: 'Some selected properties are inactive or unavailable.',
            });
        }

        const assigned = [];
        const alreadyAssigned = [];
        const deactivated = [];

        for (const property of selectedProperties) {
            let membership = await PropertyMember.findOne({
                user: userId,
                organization: req.organizationId,
                property: property._id,
            });

            if (membership) {
                if (membership.role === 'admin') {
                    alreadyAssigned.push({
                        propertyId: property._id,
                        propertyName: property.name,
                    });
                    continue;
                }

                if (membership.status !== 'active') {
                    membership.status = 'active';
                    await membership.save();

                    assigned.push({
                        propertyId: property._id,
                        propertyName: property.name,
                    });
                } else {
                    alreadyAssigned.push({
                        propertyId: property._id,
                        propertyName: property.name,
                    });
                }

                continue;
            }

            await PropertyMember.create({
                user: userId,
                organization: req.organizationId,
                property: property._id,
                role: 'agent',
                status: 'active',
                permissions: {
                    manageAgents: false,
                    manageSettings: false,
                    manageWidget: false,
                    manageConversations: true,
                    viewReports: false,
                },
            });

            assigned.push({
                propertyId: property._id,
                propertyName: property.name,
            });
        }

        const uncheckedPropertyIds = manageableIds.filter(
            (id) => !selectedIds.includes(id)
        );

        if (uncheckedPropertyIds.length > 0) {
            const membershipsToDeactivate = await PropertyMember.find({
                user: userId,
                organization: req.organizationId,
                property: { $in: uncheckedPropertyIds },
                role: 'agent',
                status: 'active',
            });

            for (const membership of membershipsToDeactivate) {
                membership.status = 'inactive';
                await membership.save();

                const property = await Property.findById(
                    membership.property
                ).select('name');

                deactivated.push({
                    propertyId: membership.property,
                    propertyName: property?.name || 'Property',
                });
            }
        }

        return res.status(200).json({
            success: true,
            message: 'Agent property assignments synchronized successfully.',
            assigned,
            alreadyAssigned,
            deactivated,
        });
    } catch (error) {
        console.error('Synchronize agent properties error:', error);

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'A membership already exists. Please refresh and try again.',
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Unable to update agent property assignments.',
        });
    }
};


