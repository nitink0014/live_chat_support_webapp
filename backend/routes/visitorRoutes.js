
import express from 'express';

import {
    trackVisitor,
    identifyVisitor,
    getVisitors,
    getVisitorDetails,
} from '../controllers/visitorController.js';

import protect from '../middleware/authMiddleware.js';
import propertyAccess from '../middleware/propertyAccessMiddleware.js';

const router = express.Router();

// Public visitor routes
router.post('/track', trackVisitor);
router.post('/identify', identifyVisitor);

// Protected agent routes
router.get('/', protect, propertyAccess, getVisitors);
router.get('/:visitorId', protect, propertyAccess, getVisitorDetails);

export default router;
