
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import User from '../models/User.js';
import Organization from '../models/Organization.js';
import Property from '../models/Property.js';
import PropertyMember from '../models/PropertyMember.js';

const cookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
});

const generateToken = (userId) => {
    if (!process.env.JWT_SECRET) {
        throw new Error('JWT_SECRET is not configured');
    }

    return jwt.sign(
        { id: userId },
        process.env.JWT_SECRET,
        { expiresIn: '7d' }
    );
};

// REGISTER ADMIN
export const register = async (req, res) => {
    try {
        const {
            name,
            email,
            password,
            organizationName,
            propertyName,
            websiteUrl,
        } = req.body;

        if (
            !name ||
            !email ||
            !password ||
            !organizationName ||
            !propertyName ||
            !websiteUrl
        ) {
            return res.status(400).json({
                success: false,
                message: 'All registration fields are required.',
            });
        }

        if (
            typeof name !== 'string' ||
            typeof email !== 'string' ||
            typeof password !== 'string' ||
            typeof organizationName !== 'string' ||
            typeof propertyName !== 'string' ||
            typeof websiteUrl !== 'string'
        ) {
            return res.status(400).json({
                success: false,
                message: 'Invalid registration details.',
            });
        }

        if (name.trim().length < 2 || name.trim().length > 80) {
            return res.status(400).json({
                success: false,
                message: 'Name must be between 2 and 80 characters.',
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                success: false,
                message: 'Password must contain at least 8 characters.',
            });
        }

        if (
            organizationName.trim().length < 2 ||
            propertyName.trim().length < 2
        ) {
            return res.status(400).json({
                success: false,
                message: 'Organization and property names must contain at least 2 characters.',
            });
        }

        let normalizedWebsiteUrl;

        try {
            const parsedUrl = new URL(websiteUrl.trim());

            if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
                throw new Error('Invalid website protocol');
            }

            normalizedWebsiteUrl = parsedUrl.origin;
        } catch {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid website URL.',
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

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

        const baseSlug = organizationName
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'organization';

        const organizationSlug =
            `${baseSlug}-${new mongoose.Types.ObjectId().toString().slice(-6)}`;

        const session = await mongoose.startSession();

        let createdUser;
        let createdProperty;

        try {
            await session.withTransaction(async () => {

                const [user] = await User.create(
                    [{
                        name: name.trim(),
                        email: normalizedEmail,
                        password: hashedPassword,
                    }],
                    { session }
                );

                const [organization] = await Organization.create(
                    [{
                        name: organizationName.trim(),
                        slug: organizationSlug,
                        owner: user._id,
                    }],
                    { session }
                );

                const hostname = new URL(
                    normalizedWebsiteUrl
                ).hostname.toLowerCase();

                const [property] = await Property.create(
                    [{
                        organization: organization._id,
                        name: propertyName.trim(),
                        websiteUrl: normalizedWebsiteUrl,
                        allowedDomains: [hostname],
                    }],
                    { session }
                );

                await PropertyMember.create(
                    [{
                        user: user._id,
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
                    }],
                    { session }
                );

                createdUser = user;
                createdProperty = property;
            });

        } finally {
            await session.endSession();
        }

        // Registration does not automatically log the user in.
        // The user must log in through the existing login page.

        return res.status(201).json({
            success: true,
            message: 'Admin account created successfully. Please log in.',
            user: {
                id: createdUser._id,
                name: createdUser.name,
                email: createdUser.email,
            },
            property: {
                id: createdProperty._id,
                name: createdProperty.name,
            },
        });

    } catch (error) {
        console.error('Registration error:', error);

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'An account or organization with these details already exists.',
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Unable to create your account.',
        });
    }
};

// LOGIN
export const login = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (
            typeof email !== 'string' ||
            typeof password !== 'string' ||
            !email.trim() ||
            !password
        ) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required.',
            });
        }

        const user = await User.findOne({
            email: email.trim().toLowerCase(),
        }).select('+password');

        if (!user) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password.',
            });
        }

        if (user.status !== 'active') {
            return res.status(403).json({
                success: false,
                message: 'Your account is not active.',
            });
        }

        const passwordMatches = await bcrypt.compare(
            password,
            user.password
        );

        if (!passwordMatches) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password.',
            });
        }

        user.lastLoginAt = new Date();
        await user.save();

        const token = generateToken(user._id);

        res.cookie(
            'chat_support_token',
            token,
            cookieOptions()
        );

        return res.status(200).json({
            success: true,
            message: 'Login successful.',
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
            },
        });

    } catch (error) {
        console.error('Login error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to log in.',
        });
    }
};

// LOGOUT
export const logout = (req, res) => {
    res.clearCookie(
        'chat_support_token',
        cookieOptions()
    );

    return res.status(200).json({
        success: true,
        message: 'Logged out successfully.',
    });
};

// CURRENT LOGGED-IN USER
export const getMe = (req, res) => {
    return res.status(200).json({
        success: true,
        user: {
            id: req.user._id,
            name: req.user.name,
            email: req.user.email,
        },
    });
};

// UPDATE PROFILE
export const updateProfile = async (req, res) => {
    try {
        const { name, email } = req.body;

        if (
            typeof name !== 'string' ||
            typeof email !== 'string' ||
            !name.trim() ||
            !email.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: 'Name and email are required.',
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

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailRegex.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email address.',
            });
        }

        // Check whether another user already uses this email.
        const existingUser = await User.findOne({
            email: normalizedEmail,
            _id: { $ne: req.user._id },
        });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: 'This email address is already in use.',
            });
        }

        const user = await User.findByIdAndUpdate(
            req.user._id,
            {
                $set: {
                    name: normalizedName,
                    email: normalizedEmail,
                },
            },
            {
                new: true,
                runValidators: true,
            }
        );

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User account not found.',
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Profile updated successfully.',
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
            },
        });

    } catch (error) {
        console.error('Update profile error:', error);

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'This email address is already in use.',
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Unable to update profile.',
        });
    }
};


// CHANGE PASSWORD
export const changePassword = async (req, res) => {
    try {
        const {
            currentPassword,
            newPassword,
            confirmPassword,
        } = req.body;

        if (
            typeof currentPassword !== 'string' ||
            typeof newPassword !== 'string' ||
            typeof confirmPassword !== 'string' ||
            !currentPassword ||
            !newPassword ||
            !confirmPassword
        ) {
            return res.status(400).json({
                success: false,
                message: 'All password fields are required.',
            });
        }

        if (newPassword.length < 8) {
            return res.status(400).json({
                success: false,
                message: 'New password must contain at least 8 characters.',
            });
        }

        if (newPassword !== confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'New password and confirm password do not match.',
            });
        }

        if (currentPassword === newPassword) {
            return res.status(400).json({
                success: false,
                message: 'New password must be different from current password.',
            });
        }

        // Password is select:false in the User model,
        // so explicitly request it here.
        const user = await User.findById(req.user._id)
            .select('+password');

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User account not found.',
            });
        }

        const passwordMatches = await bcrypt.compare(
            currentPassword,
            user.password
        );

        if (!passwordMatches) {
            return res.status(401).json({
                success: false,
                message: 'Current password is incorrect.',
            });
        }

        // Hash the new password before saving.
        user.password = await bcrypt.hash(newPassword, 12);

        await user.save();

        return res.status(200).json({
            success: true,
            message: 'Password changed successfully.',
        });

    } catch (error) {
        console.error('Change password error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to change password.',
        });
    }
};
