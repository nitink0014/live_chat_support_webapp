
import mongoose from 'mongoose';

import Property from '../models/Property.js';
import PropertyMember from '../models/PropertyMember.js';
import Invitation from '../models/Invitation.js';

// ==========================================
// GET ALL MEMBERS OF THE SELECTED PROPERTY
// ==========================================

export const getPropertyAgents = async (req, res) => {
    try {
        const members = await PropertyMember.find({
            organization: req.organizationId,
            property: req.propertyId,
        })
            .populate({
                path: 'user',
                select: 'name email status',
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
// GET PENDING INVITATIONS
// ==========================================

export const getPendingInvitations = async (req, res) => {
    try {
        if (!req.membership.permissions.manageAgents) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to manage agents.',
            });
        }

        const invitations = await Invitation.find({
            organization: req.organizationId,
            property: req.propertyId,
            status: 'pending',
            expiresAt: { $gt: new Date() },
        })
            .populate('invitedBy', 'name email')
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: invitations.length,
            invitations: invitations.map((invitation) => ({
                invitationId: invitation._id,
                email: invitation.email,
                role: invitation.role,
                status: invitation.status,
                invitedBy: invitation.invitedBy
                    ? {
                        name: invitation.invitedBy.name,
                        email: invitation.invitedBy.email,
                    }
                    : null,
                expiresAt: invitation.expiresAt,
                createdAt: invitation.createdAt,
            })),
        });
    } catch (error) {
        console.error('Get pending invitations error:', error);

        return res.status(500).json({
            success: false,
            message: 'Failed to retrieve pending invitations.',
        });
    }
};


// ==========================================
// UPDATE MEMBER ROLE
// ==========================================

export const updateMemberRole = async (req, res) => {
    try {
        if (!req.membership.permissions.manageAgents) {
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

export const updateMemberStatus = async (req, res) => {
    try {
        if (!req.membership.permissions.manageAgents) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to manage agents.',
            });
        }

        const { membershipId } = req.params;
        const { status } = req.body;

        if (!mongoose.Types.ObjectId.isValid(membershipId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid membership ID.',
            });
        }

        if (!['active', 'inactive'].includes(status)) {
            return res.status(400).json({
                success: false,
                message: 'Status must be either active or inactive.',
            });
        }

        const targetMember = await PropertyMember.findOne({
            _id: membershipId,
            organization: req.organizationId,
            property: req.propertyId,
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
                message: 'You cannot change your own membership status.',
            });
        }

        if (
            targetMember.role === 'admin' &&
            targetMember.status === 'active' &&
            status === 'inactive'
        ) {
            const adminCount = await PropertyMember.countDocuments({
                organization: req.organizationId,
                property: req.propertyId,
                role: 'admin',
                status: 'active',
            });

            if (adminCount <= 1) {
                return res.status(400).json({
                    success: false,
                    message: 'Cannot deactivate the last active admin.',
                });
            }
        }

        targetMember.status = status;
        await targetMember.save();

        return res.status(200).json({
            success: true,
            message: `Member ${status === 'active' ? 'reactivated' : 'deactivated'} successfully.`,
            membership: {
                membershipId: targetMember._id,
                role: targetMember.role,
                status: targetMember.status,
            },
        });
    } catch (error) {
        console.error('Update member status error:', error);

        return res.status(500).json({
            success: false,
            message: 'Failed to update member status.',
        });
    }
};


// ==========================================
// REVOKE PENDING INVITATION
// ==========================================

export const revokeInvitation = async (req, res) => {
    try {
        if (!req.membership.permissions.manageAgents) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to manage agents.',
            });
        }

        const { invitationId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(invitationId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid invitation ID.',
            });
        }

        const invitation = await Invitation.findOne({
            _id: invitationId,
            organization: req.organizationId,
            property: req.propertyId,
            status: 'pending',
            expiresAt: { $gt: new Date() },
        });

        if (!invitation) {
            return res.status(404).json({
                success: false,
                message: 'Pending invitation not found or already expired.',
            });
        }

        invitation.status = 'revoked';
        await invitation.save();

        return res.status(200).json({
            success: true,
            message: 'Invitation revoked successfully.',
            invitation: {
                invitationId: invitation._id,
                email: invitation.email,
                status: invitation.status,
            },
        });
    } catch (error) {
        console.error('Revoke invitation error:', error);

        return res.status(500).json({
            success: false,
            message: 'Failed to revoke invitation.',
        });
    }
};


// ==========================================
// GET AN AGENT'S EXISTING PROPERTY ASSIGNMENTS
// ==========================================

export const getAgentProperties = async (req, res) => {
    try {
        if (!req.membership.permissions.manageAgents) {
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

        // Find properties where the current admin has permission
        // to manage agents.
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

        // Verify the target agent belongs to this organization.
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

        // Return only active agent memberships in manageable properties.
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
        if (!req.membership.permissions.manageAgents) {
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

        // Empty array is allowed. It means remove all assignments
        // within the current admin's manageable properties.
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

        // Find all properties the current admin can manage.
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

        // Do not allow changes to properties outside admin access.
        const hasUnauthorizedProperty = selectedIds.some(
            (id) => !manageableIds.includes(id)
        );

        if (hasUnauthorizedProperty) {
            return res.status(403).json({
                success: false,
                message: 'You cannot manage one or more selected properties.',
            });
        }

        // Confirm target user is an agent in this organization.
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

        // Validate selected properties.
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

        // STEP 1: Create or reactivate selected properties.
        for (const property of selectedProperties) {
            let membership = await PropertyMember.findOne({
                user: userId,
                organization: req.organizationId,
                property: property._id,
            });

            if (membership) {
                // Never change an admin membership.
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

        // STEP 2: Deactivate unchecked properties.
        // This query is restricted to properties the current admin
        // is authorized to manage.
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
                // Extra safety: only deactivate agent memberships.
                if (membership.role !== 'agent') {
                    continue;
                }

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
