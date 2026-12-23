
import User from '../models/User.js';
import Organization from '../models/Organization.js';
import Property from '../models/Property.js';
import PropertyMember from '../models/PropertyMember.js';

import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

// ==========================================
// GENERATE JWT TOKEN
// ==========================================

const generateToken = (userId) => {
    if (!process.env.JWT_SECRET) {
        throw new Error('JWT_SECRET is missing from environment variables.');
    }

    return jwt.sign(
        { id: userId },
        process.env.JWT_SECRET,
        { expiresIn: '7d' }
    );
};

// ==========================================
// COOKIE CONFIGURATION
// ==========================================

const cookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
});

// ==========================================
// GENERATE UNIQUE ORGANIZATION SLUG
// ==========================================

const generateOrganizationSlug = async (name) => {
    const baseSlug =
        name
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'organization';

    let slug = baseSlug;
    let counter = 1;

    while (await Organization.exists({ slug })) {
        counter++;
        slug = `${baseSlug}-${counter}`;
    }

    return slug;
};

// ==========================================
// REGISTER ADMIN + ORGANIZATION + PROPERTY
// ==========================================

export const register = async (req, res) => {
    let createdUser = null;
    let createdOrganization = null;
    let createdProperty = null;
    let createdMembership = null;

    try {
        console.log('========== REGISTER API HIT ==========');

        console.log('Registration body:', {
            name: req.body?.name,
            email: req.body?.email,
            organizationName: req.body?.organizationName,
            propertyName: req.body?.propertyName,
            websiteUrl: req.body?.websiteUrl,
        });

        const {
            name,
            email,
            password,
            organizationName,
            propertyName,
            websiteUrl,
        } = req.body || {};

        // Validate required fields
        if (
            typeof name !== 'string' ||
            typeof email !== 'string' ||
            typeof password !== 'string' ||
            typeof organizationName !== 'string' ||
            typeof propertyName !== 'string' ||
            typeof websiteUrl !== 'string' ||
            !name.trim() ||
            !email.trim() ||
            !password ||
            !organizationName.trim() ||
            !propertyName.trim() ||
            !websiteUrl.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: 'All admin, organization and website fields are required.',
            });
        }

        // Validate admin name
        if (name.trim().length < 2 || name.trim().length > 80) {
            return res.status(400).json({
                success: false,
                message: 'Name must contain between 2 and 80 characters.',
            });
        }

        // Validate email
        const normalizedEmail = email.trim().toLowerCase();

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email address.',
            });
        }

        // Validate password
        if (password.length < 8 || password.length > 128) {
            return res.status(400).json({
                success: false,
                message: 'Password must contain between 8 and 128 characters.',
            });
        }

        // Validate organization name
        if (
            organizationName.trim().length < 2 ||
            organizationName.trim().length > 100
        ) {
            return res.status(400).json({
                success: false,
                message: 'Organization name must contain between 2 and 100 characters.',
            });
        }

        // Validate property name
        if (
            propertyName.trim().length < 2 ||
            propertyName.trim().length > 100
        ) {
            return res.status(400).json({
                success: false,
                message: 'Property name must contain between 2 and 100 characters.',
            });
        }

        // Validate website URL
        let parsedUrl;

        try {
            parsedUrl = new URL(websiteUrl.trim());

            if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
                throw new Error('Invalid protocol');
            }

            if (parsedUrl.username || parsedUrl.password) {
                throw new Error('Credentials are not allowed.');
            }
        } catch {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid website URL.',
            });
        }

        // Check existing user
        const existingUser = await User.findOne({
            email: normalizedEmail,
        });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: 'An account with this email already exists.',
            });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 12);

        // STEP 1: CREATE USER
        createdUser = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            password: hashedPassword,
        });

        console.log(
            'STEP 1 SUCCESS: User created:',
            createdUser._id.toString()
        );

        // STEP 2: CREATE ORGANIZATION
        createdOrganization = await Organization.create({
            name: organizationName.trim(),
            slug: await generateOrganizationSlug(organizationName.trim()),
            owner: createdUser._id,
        });

        console.log(
            'STEP 2 SUCCESS: Organization created:',
            createdOrganization._id.toString()
        );

        // Normalize website URL
        const normalizedWebsiteUrl = parsedUrl.origin;
        const hostname = parsedUrl.host.toLowerCase();

        // STEP 3: CREATE PROPERTY
        createdProperty = await Property.create({
            organization: createdOrganization._id,
            name: propertyName.trim(),
            websiteUrl: normalizedWebsiteUrl,
            allowedDomains: [hostname],
            timezone: 'Asia/Kolkata',
        });

        console.log(
            'STEP 3 SUCCESS: Property created:',
            createdProperty._id.toString()
        );

        // STEP 4: CREATE ADMIN MEMBERSHIP
        createdMembership = await PropertyMember.create({
            user: createdUser._id,
            organization: createdOrganization._id,
            property: createdProperty._id,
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

        console.log(
            'STEP 4 SUCCESS: Membership created:',
            createdMembership._id.toString()
        );

        // GENERATE TOKEN
        const token = generateToken(createdUser._id);

        // SET AUTHENTICATION COOKIE
        res.cookie(
            'chat_support_token',
            token,
            cookieOptions()
        );

        console.log('REGISTRATION COMPLETED SUCCESSFULLY');

        return res.status(201).json({
            success: true,
            message: 'Admin account and workspace created successfully.',

            user: {
                id: createdUser._id,
                name: createdUser.name,
                email: createdUser.email,
                mustChangePassword:
                    createdUser.mustChangePassword === true,
            },

            organization: {
                id: createdOrganization._id,
                name: createdOrganization.name,
                slug: createdOrganization.slug,
            },

            property: {
                propertyId: createdProperty._id,
                propertyName: createdProperty.name,
                websiteUrl: createdProperty.websiteUrl,
                allowedDomains: createdProperty.allowedDomains,
                timezone: createdProperty.timezone,
            },

            membership: {
                id: createdMembership._id,
                role: createdMembership.role,
                permissions: createdMembership.permissions,
            },
        });

    } catch (error) {
        console.error('========== REGISTER ERROR ==========');
        console.error(error);

        // CLEANUP PARTIALLY CREATED RECORDS
        try {
            if (createdMembership) {
                await PropertyMember.deleteOne({
                    _id: createdMembership._id,
                });
            }

            if (createdProperty) {
                await Property.deleteOne({
                    _id: createdProperty._id,
                });
            }

            if (createdOrganization) {
                await Organization.deleteOne({
                    _id: createdOrganization._id,
                });
            }

            if (createdUser) {
                await User.deleteOne({
                    _id: createdUser._id,
                });
            }
        } catch (cleanupError) {
            console.error('Registration cleanup error:', cleanupError);
        }

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'This email or organization slug already exists.',
            });
        }

        return res.status(500).json({
            success: false,
            message: error.message || 'Unable to create admin account and workspace.',
        });
    }
};

// ==========================================
// LOGIN
// ==========================================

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
                mustChangePassword: user.mustChangePassword === true,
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

// ==========================================
// CURRENT LOGGED-IN USER
// ==========================================

export const getMe = (req, res) => {
    return res.status(200).json({
        success: true,
        user: {
            id: req.user._id,
            name: req.user.name,
            email: req.user.email,
            mustChangePassword: req.user.mustChangePassword === true,
        },
    });
};

// ==========================================
// UPDATE PROFILE
// ==========================================

export const updateProfile = async (req, res) => {
    try {
        const { name, email } = req.body;

        const user = await User.findById(req.user._id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User account not found.',
            });
        }

        if (name !== undefined) {
            if (
                typeof name !== 'string' ||
                name.trim().length < 2 ||
                name.trim().length > 80
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Name must contain between 2 and 80 characters.',
                });
            }

            user.name = name.trim();
        }

        if (email !== undefined) {
            if (typeof email !== 'string' || !email.trim()) {
                return res.status(400).json({
                    success: false,
                    message: 'A valid email is required.',
                });
            }

            const normalizedEmail = email.trim().toLowerCase();

            const existingUser = await User.findOne({
                email: normalizedEmail,
                _id: { $ne: user._id },
            });

            if (existingUser) {
                return res.status(409).json({
                    success: false,
                    message: 'This email is already in use.',
                });
            }

            user.email = normalizedEmail;
        }

        await user.save();

        return res.status(200).json({
            success: true,
            message: 'Profile updated successfully.',
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                mustChangePassword: user.mustChangePassword === true,
            },
        });

    } catch (error) {
        console.error('Update profile error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to update profile.',
        });
    }
};

// ==========================================
// CHANGE PASSWORD
// ==========================================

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

        if (newPassword.length < 8 || newPassword.length > 128) {
            return res.status(400).json({
                success: false,
                message: 'New password must contain between 8 and 128 characters.',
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

        user.password = await bcrypt.hash(newPassword, 12);
        user.mustChangePassword = false;

        await user.save();

        return res.status(200).json({
            success: true,
            message: 'Password changed successfully.',
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                mustChangePassword: user.mustChangePassword,
            },
        });

    } catch (error) {
        console.error('Change password error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to change password.',
        });
    }
};

// ==========================================
// LOGOUT
// ==========================================

export const logout = async (req, res) => {
    try {
        res.clearCookie(
            'chat_support_token',
            cookieOptions()
        );

        return res.status(200).json({
            success: true,
            message: 'Logged out successfully.',
        });

    } catch (error) {
        console.error('Logout error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to log out.',
        });
    }
};
