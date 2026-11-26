import express from 'express';

import {
    createWidget,
    getWidget,
    updateWidget,
    updateWidgetStatus,
    getPublicWidget,
} from '../controllers/widgetController.js';

import protect from '../middleware/authMiddleware.js';
import propertyAccess from '../middleware/propertyAccessMiddleware.js';

const router = express.Router();

// Public route - must come before authentication middleware
router.get('/public/:publicKey', getPublicWidget);

// Protected widget management routes
router.use(protect, propertyAccess);

router.post('/', createWidget);
router.get('/', getWidget);
router.patch('/', updateWidget);
router.patch('/status', updateWidgetStatus);

export default router;