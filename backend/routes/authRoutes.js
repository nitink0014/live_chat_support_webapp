
import express from 'express';

import {
    register,
    login,
    logout,
    getMe,
    updateProfile,
    changePassword,
} from '../controllers/authController.js';

import protect from '../middleware/authMiddleware.js';

const router = express.Router();

// Public routes
router.post('/register', register);
router.post('/login', login);

// Protected routes
router.post('/logout', protect, logout);
router.get('/me', protect, getMe);

// Profile settings
router.patch('/profile', protect, updateProfile);

// Security settings
router.patch('/change-password', protect, changePassword);

export default router;
