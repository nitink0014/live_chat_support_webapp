
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const protect = async (req, res, next) => {
    try {
        const token = req.cookies?.chat_support_token;

        if (!token) {
            return res.status(401).json({
                success: false,
                message: 'Authentication required. Please log in.',
            });
        }

        if (!process.env.JWT_SECRET) {
            throw new Error('JWT_SECRET is missing from environment variables.');
        }

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        const user = await User.findById(decoded.id);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: 'User account not found.',
            });
        }

        // Check the latest global account status.
        if (user.status !== 'active') {
            return res.status(403).json({
                success: false,
                code: 'ACCOUNT_INACTIVE',
                message: 'Your account has been deactivated. Please contact your administrator.',
            });
        }

        req.user = user;

        // Restrict users who must change their temporary password.
        if (user.mustChangePassword) {
            const isAuthRoute = req.baseUrl.endsWith('/auth');

            const allowedRoutes = [
                isAuthRoute &&
                req.method === 'GET' &&
                req.path === '/me',

                isAuthRoute &&
                req.method === 'PATCH' &&
                req.path === '/change-password',

                isAuthRoute &&
                req.method === 'POST' &&
                req.path === '/logout',
            ];

            if (!allowedRoutes.some(Boolean)) {
                return res.status(403).json({
                    success: false,
                    code: 'MUST_CHANGE_PASSWORD',
                    message: 'Please change your temporary password before accessing other features.',
                });
            }
        }

        return next();

    } catch (error) {
        if (
            error.name === 'JsonWebTokenError' ||
            error.name === 'TokenExpiredError'
        ) {
            return res.status(401).json({
                success: false,
                message: 'Invalid or expired authentication token.',
            });
        }

        console.error('Authentication error:', error);

        return res.status(500).json({
            success: false,
            message: 'Authentication failed.',
        });
    }
};

export default protect;
