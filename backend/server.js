
import 'dotenv/config';

import { createServer } from 'http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';

import connectDB from './config/db.js';
import initializeSocketServer from './sockets/socketServer.js';

// Routes
import authRoutes from './routes/authRoutes.js';
import propertyRoutes from './routes/propertyRoutes.js';
import pushSubscriptionRoutes from './routes/pushSubscriptionRoutes.js';
import invitationRoutes from './routes/invitationRoutes.js';
import agentRoutes from './routes/agentRoutes.js';
import conversationRoutes from './routes/conversationRoutes.js';
import widgetRoutes from './routes/widgetRoutes.js';
import visitorRoutes from './routes/visitorRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';

// Middleware
import protect from './middleware/authMiddleware.js';
import propertyAccess from './middleware/propertyAccessMiddleware.js';

const app = express();

// ==================================
// CORS CONFIGURATION
// ==================================

const allowedOrigins = [
    process.env.CLIENT_URL || 'http://localhost:5173',

    // Additional trusted origins from environment variables
    ...(process.env.ALLOWED_ORIGINS || '')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
];

// Allow local widget testing only outside production.
if (process.env.NODE_ENV !== 'production') {
    allowedOrigins.push(
        'http://127.0.0.1:5500',
        'http://localhost:5500',
        'http://localhost:5174'
    );
}

app.use(cors({
    origin: (origin, callback) => {
        // Allow requests without an Origin header (e.g. Postman).
        if (!origin) {
            return callback(null, true);
        }

        if (allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        console.warn('CORS blocked origin:', origin);

        return callback(new Error('Origin not allowed by CORS.'));
    },

    credentials: true,
}));

// ==================================
// SECURITY
// ==================================

app.use(helmet());

// ==================================
// GLOBAL MIDDLEWARE
// ==================================

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// ==================================
// HEALTH CHECK
// ==================================

app.get('/api/health', (req, res) => {
    res.status(200).json({
        success: true,
        message: 'Chat Support API is running',
    });
});

// ==================================
// API ROUTES
// ==================================

app.use('/api/auth', authRoutes);
app.use('/api/properties', propertyRoutes);
app.use('/api/notifications', pushSubscriptionRoutes);
app.use('/api/invitations', invitationRoutes);
app.use('/api/agents', agentRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/widgets', widgetRoutes);
app.use('/api/visitors', visitorRoutes);
app.use('/api/dashboard', dashboardRoutes);

// ==================================
// TEMPORARY DEBUGGING ROUTE
// ==================================

app.get('/api/test/headers', (req, res) => {
    res.status(200).json({
        success: true,
        propertyId: req.headers['x-property-id'] || null,
        receivedHeaders: req.headers,
    });
});

// ==================================
// TEMPORARY PROPERTY AUTHORIZATION TEST
// ==================================

app.get(
    '/api/test/property-access',
    protect,
    propertyAccess,
    (req, res) => {
        res.status(200).json({
            success: true,
            message: 'Property access verified successfully.',
            userId: req.user._id,
            organizationId: req.organizationId,
            propertyId: req.propertyId,
            propertyName: req.property.name,
            role: req.membership.role,
        });
    }
);

// ==================================
// 404 HANDLER
// ==================================

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: 'API route not found.',
    });
});

// ==================================
// GLOBAL ERROR HANDLER
// ==================================

app.use((error, req, res, next) => {
    console.error('Unhandled server error:', error);

    res.status(500).json({
        success: false,
        message: 'Internal server error.',
    });
});

// ==================================
// SERVER STARTUP
// ==================================

const PORT = process.env.PORT || 5000;

const startServer = async () => {
    try {
        await connectDB();

        const httpServer = createServer(app);

        const io = initializeSocketServer(httpServer);

        app.set('io', io);

        httpServer.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
            console.log('Socket.IO server initialized.');
            console.log('Allowed CORS origins:', allowedOrigins);
        });

    } catch (error) {
        console.error('Server startup failed:', error);
        process.exit(1);
    }
};

startServer();
