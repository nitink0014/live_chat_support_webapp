
import Conversation from '../models/Conversation.js';
import Visitor from '../models/Visitor.js';

export const getDashboardSummary = async (req, res) => {
    try {
        const organizationId = req.organizationId;
        const propertyId = req.propertyId;

        if (!organizationId || !propertyId) {
            return res.status(400).json({
                success: false,
                message: 'Organization or property context is missing.',
            });
        }

        // Consider visitors active if they were seen in the last 5 minutes.
        const onlineThreshold = new Date(Date.now() - 5 * 60 * 1000);

        const visitorFilter = {
            organization: organizationId,
            property: propertyId,
        };

        const conversationFilter = {
            organization: organizationId,
            property: propertyId,
        };

        const onlineVisitorFilter = {
            ...visitorFilter,
            isOnline: true,
            lastSeen: { $gte: onlineThreshold },
        };

        const [
            totalVisitors,
            activeVisitors,
            totalConversations,
            openConversations,
            closedConversations,
            recentConversations,
        ] = await Promise.all([
            Visitor.countDocuments(visitorFilter),

            Visitor.countDocuments(onlineVisitorFilter),

            Conversation.countDocuments(conversationFilter),

            Conversation.countDocuments({
                ...conversationFilter,
                status: 'open',
            }),

            Conversation.countDocuments({
                ...conversationFilter,
                status: 'closed',
            }),

            Conversation.find(conversationFilter)
                .populate('visitor', 'name email isOnline lastSeen')
                .populate('assignedAgent', 'name email')
                .sort({ lastMessageAt: -1 })
                .limit(5)
                .lean(),
        ]);

        return res.status(200).json({
            success: true,
            summary: {
                totalVisitors,
                activeVisitors,
                totalConversations,
                openConversations,
                closedConversations,
            },
            recentConversations,
        });
    } catch (error) {
        console.error('Dashboard summary error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to load dashboard summary.',
        });
    }
};
