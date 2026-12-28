
import 'dotenv/config';

import express from 'express';
import { createServer } from 'http';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';

import connectDB from './config/db.js';
import initializeSocketServer from './sockets/socketServer.js';

// Routes
import authRoutes from './routes/authRoutes.js';
import propertyRoutes from './routes/propertyRoutes.js';
import agentRoutes from './routes/agentRoutes.js';
import conversationRoutes from './routes/conversationRoutes.js';
import widgetRoutes from './routes/widgetRoutes.js';
import visitorRoutes from './routes/visitorRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import pushSubscriptionRoutes from './routes/pushSubscriptionRoutes.js';

const app = express();
const server = createServer(app);

const PORT = process.env.PORT || 5000;

// ---------------------------------------------
// 1. Normalize origins
// ---------------------------------------------

const normalizeOrigin = (value) => {
    if (!value) return null;

    try {
        return new URL(value.trim()).origin;
    } catch {
        return null;
    }
};

// ---------------------------------------------
// 2. Trusted origins for private APIs
// ---------------------------------------------

const configuredOrigins = [
    process.env.CLIENT_URL,
    ...(process.env.ALLOWED_ORIGINS || '').split(','),
];

const developmentOrigins =
    process.env.NODE_ENV !== 'production'
        ? [
              'http://localhost:5173',
              'http://localhost:5174',
              'http://localhost:5500',
          ]
        : [];

const trustedOrigins = [
    ...new Set(
        [...configuredOrigins, ...developmentOrigins]
            .map(normalizeOrigin)
            .filter(Boolean)
    ),
];

console.log('Trusted CORS origins:', trustedOrigins);

// ---------------------------------------------
// 3. Identify public widget requests
// ---------------------------------------------

const isPublicWidgetRequest = (req) => {
    const path = req.path;

    const method =
        req.method === 'OPTIONS'
            ? req
                  .get('access-control-request-method')
                  ?.toUpperCase()
            : req.method;

    if (!method) return false;

    // Public widget configuration
    if (
        method === 'GET' &&
        /^\/api\/widgets\/public\/[^/]+\/?$/.test(path)
    ) {
        return true;
    }

    // Public visitor tracking and identification
    if (
        method === 'POST' &&
        [
            '/api/visitors/track',
            '/api/visitors/identify',
        ].includes(path)
    ) {
        return true;
    }

   // Public conversation creation
if (
    method === 'POST' &&
    [
        '/api/conversations',
        '/api/conversations/start',
    ].includes(path)
) {
    return true;
}
    // Public visitor messages
    if (
        method === 'POST' &&
        path === '/api/conversations/messages'
    ) {
        return true;
    }

    // Public visitor message history
    if (
        method === 'GET' &&
        /^\/api\/conversations\/visitor\/[^/]+\/messages\/?$/.test(
            path
        )
    ) {
        return true;
    }

    return false;
};

// ---------------------------------------------
// 4. Public widget CORS
// ---------------------------------------------

const publicWidgetCors = cors({
    origin: '*',
    credentials: false,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: [
        'Content-Type',
        'Authorization',
    ],
    optionsSuccessStatus: 204,
});

// ---------------------------------------------
// 5. Private API CORS
// ---------------------------------------------

const privateCors = cors({
    origin: (origin, callback) => {
        // Allow requests without an Origin header
        if (!origin) {
            return callback(null, true);
        }

        const normalizedOrigin = normalizeOrigin(origin);

        if (trustedOrigins.includes(normalizedOrigin)) {
            return callback(null, true);
        }

        console.error('Private CORS blocked origin:', origin);

        return callback(
            new Error('Origin not allowed by CORS.')
        );
    },

    credentials: true,

    methods: [
        'GET',
        'POST',
        'PUT',
        'PATCH',
        'DELETE',
        'OPTIONS',
    ],

    allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Property-Id',
    ],

    optionsSuccessStatus: 204,
});

// ---------------------------------------------
// 6. Apply CORS before other middleware
// ---------------------------------------------

app.use((req, res, next) => {
    const publicRequest = isPublicWidgetRequest(req);

    console.log('CORS DEBUG:', {
        method: req.method,
        path: req.path,
        origin: req.get('origin'),
        requestedMethod: req.get(
            'access-control-request-method'
        ),
        publicRequest,
    });

    if (publicRequest) {
        return publicWidgetCors(req, res, next);
    }

    return privateCors(req, res, next);
});

// ---------------------------------------------
// 7. Security and body middleware
// ---------------------------------------------

app.use(helmet());

app.use(
    express.json({
        limit: '10mb',
    })
);

app.use(
    express.urlencoded({
        extended: true,
        limit: '10mb',
    })
);

app.use(cookieParser());

// ---------------------------------------------
// 8. Health check
// ---------------------------------------------

app.get('/', (req, res) => {
    res.status(200).json({
        success: true,
        message: 'Live Chat Support API is running',
    });
});

// ---------------------------------------------
// 9. API routes
// ---------------------------------------------

app.use('/api/auth', authRoutes);

app.use('/api/properties', propertyRoutes);

app.use('/api/agents', agentRoutes);

app.use('/api/conversations', conversationRoutes);

app.use('/api/widgets', widgetRoutes);

app.use('/api/visitors', visitorRoutes);

app.use('/api/dashboard', dashboardRoutes);

// Push notification subscription routes
app.use('/api/notifications', pushSubscriptionRoutes);

// ---------------------------------------------
// 10. 404 handler
// ---------------------------------------------

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: `Route not found: ${req.method} ${req.originalUrl}`,
    });
});

// ---------------------------------------------
// 11. Global error handler
// ---------------------------------------------

app.use((err, req, res, next) => {
    console.error('Server Error:', err.message);

    if (res.headersSent) {
        return next(err);
    }

    res.status(err.status || 500).json({
        success: false,
        message:
            process.env.NODE_ENV === 'production'
                ? 'Internal server error'
                : err.message,
    });
});

// ---------------------------------------------
// 12. Start server
// ---------------------------------------------

const startServer = async () => {
    try {
        await connectDB();

        initializeSocketServer(server);

        server.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });
    } catch (error) {
        console.error('Failed to start server:', error);

        process.exit(1);
    }
};

startServer();
