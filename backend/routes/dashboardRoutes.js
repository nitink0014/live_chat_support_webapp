
import express from 'express';

import { getDashboardSummary } from '../controllers/dashboardController.js';

import protect from '../middleware/authMiddleware.js';
import propertyAccess from '../middleware/propertyAccessMiddleware.js';

const router = express.Router();

router.get(
    '/summary',
    protect,
    propertyAccess,
    getDashboardSummary
);

export default router;
