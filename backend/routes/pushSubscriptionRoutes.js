
import express from 'express';

import {
    savePushSubscription,
    removePushSubscription,
} from '../controllers/pushSubscriptionController.js';

import protect from '../middleware/authMiddleware.js';
import propertyAccess from '../middleware/propertyAccessMiddleware.js';

const router = express.Router();

// Every push endpoint requires login and active property membership.
router.use(protect, propertyAccess);

// Register a browser/device
router.post('/subscribe', savePushSubscription);

// Remove a browser/device
router.delete('/unsubscribe', removePushSubscription);

export default router;
