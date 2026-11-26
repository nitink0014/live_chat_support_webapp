
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
    MessageSquare,
    Inbox,
    Users,
    UserRound,
    Clock,
    ArrowUpRight,
    RefreshCw,
    Circle,
    Activity,
    MessagesSquare,
} from 'lucide-react';

import api from '../../services/api';
import { useProperty } from '../../context/PropertyContext';
import { useAuth } from '../../context/AuthContext';

// ==========================================
// HELPERS
// ==========================================

const getAgentId = (agent) => {
    if (!agent) return null;

    if (typeof agent === 'string') return agent;

    return agent._id || agent.userId || null;
};

const getInitials = (name) => {
    if (!name) return 'U';

    return name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join('');
};

const formatTime = (date) => {
    if (!date) return 'No activity';

    const value = new Date(date);

    if (Number.isNaN(value.getTime())) return 'No activity';

    return value.toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const getConversationList = (response) =>
    response.data?.conversations ||
    response.data?.data?.conversations ||
    [];

const getAgentList = (response) =>
    response.data?.agents ||
    response.data?.data?.agents ||
    response.data?.data ||
    [];

// ==========================================
// STAT CARD
// ==========================================

const StatCard = ({
    title,
    value,
    description,
    icon: Icon,
    iconColor,
    iconBackground,
}) => (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
        <div className="flex items-start justify-between">
            <div>
                <p className="text-sm font-medium text-slate-500">
                    {title}
                </p>

                <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
                    {value}
                </h2>
            </div>

            <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${iconBackground} ${iconColor}`}>
                <Icon size={21} />
            </div>
        </div>

        <p className="mt-4 text-xs text-slate-400">
            {description}
        </p>
    </div>
);

// ==========================================
// OVERVIEW PAGE
// ==========================================

const DashboardPage = () => {
    const {
        selectedPropertyId,
        propertiesLoading,
        role,
        permissions,
    } = useProperty();

    const { user } = useAuth();

    const currentUserId = String(user?._id || user?.id || '');

    const isAdmin = role === 'admin';
    const canViewConversations =
        permissions?.manageConversations === true;

    const [conversations, setConversations] = useState([]);
    const [agents, setAgents] = useState([]);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    // ==========================================
    // FETCH DASHBOARD DATA
    // ==========================================

    const fetchDashboardData = useCallback(async () => {
        if (!selectedPropertyId) {
            setConversations([]);
            setAgents([]);
            setLoading(false);
            return;
        }

        try {
            setLoading(true);
            setError('');

            const requests = [];

            if (canViewConversations) {
                requests.push(api.get('/conversations'));
            } else {
                requests.push(Promise.resolve(null));
            }

            requests.push(api.get('/agents'));

            const [conversationResponse, agentResponse] =
                await Promise.all(requests);

            if (conversationResponse) {
                setConversations(
                    getConversationList(conversationResponse)
                );
            } else {
                setConversations([]);
            }

            const agentList = agentResponse
                ? getAgentList(agentResponse)
                : [];

            setAgents(
                agentList.filter(
                    (agent) =>
                        agent.membershipStatus === 'active' &&
                        agent.accountStatus === 'active'
                )
            );
        } catch (err) {
            console.error('Dashboard fetch error:', err);

            setError(
                err.response?.data?.message ||
                'Unable to load dashboard data.'
            );
        } finally {
            setLoading(false);
        }
    }, [selectedPropertyId, canViewConversations]);

    useEffect(() => {
        if (propertiesLoading) return;

        fetchDashboardData();
    }, [
        propertiesLoading,
        selectedPropertyId,
        fetchDashboardData,
    ]);

    // ==========================================
    // CALCULATE STATISTICS
    // ==========================================

    const stats = useMemo(() => {
        const openConversations = conversations.filter(
            (conversation) => conversation.status !== 'closed'
        );

        const unassigned = openConversations.filter(
            (conversation) => !getAgentId(conversation.assignedAgent)
        );

        const myConversations = openConversations.filter(
            (conversation) =>
                getAgentId(conversation.assignedAgent) === currentUserId
        );

        const assigned = openConversations.filter(
            (conversation) => getAgentId(conversation.assignedAgent)
        );

        // Count unique online visitors rather than conversations.
        const onlineVisitors = new Set(
            openConversations
                .filter((conversation) => conversation.visitor?.isOnline)
                .map((conversation) => {
                    const visitor = conversation.visitor;

                    return visitor?._id || visitor?.visitorId;
                })
                .filter(Boolean)
        ).size;

        return {
            total: openConversations.length,
            unassigned: unassigned.length,
            assigned: assigned.length,
            myChats: myConversations.length,
            onlineVisitors,
            closed: conversations.filter(
                (conversation) => conversation.status === 'closed'
            ).length,
        };
    }, [conversations, currentUserId]);

    // ==========================================
    // RECENT CONVERSATIONS
    // ==========================================

    const recentConversations = useMemo(() => {
        return [...conversations]
            .sort((a, b) => {
                return (
                    new Date(b.lastMessageAt || b.createdAt || 0) -
                    new Date(a.lastMessageAt || a.createdAt || 0)
                );
            })
            .slice(0, 6);
    }, [conversations]);

    // ==========================================
    // TEAM MEMBERS
    // ==========================================

    const teamMembers = useMemo(() => {
        return [...agents]
            .filter((agent) => agent.role === 'agent')
            .slice(0, 5);
    }, [agents]);

    const activeTeamCount = agents.length;

    // ==========================================
    // LAST 7 DAYS ACTIVITY
    // ==========================================

    const weeklyActivity = useMemo(() => {
        const days = [];

        for (let i = 6; i >= 0; i--) {
            const date = new Date();
            date.setHours(0, 0, 0, 0);
            date.setDate(date.getDate() - i);

            const nextDate = new Date(date);
            nextDate.setDate(nextDate.getDate() + 1);

            const count = conversations.filter((conversation) => {
                const activityDate = new Date(
                    conversation.lastMessageAt ||
                    conversation.createdAt
                );

                return (
                    !Number.isNaN(activityDate.getTime()) &&
                    activityDate >= date &&
                    activityDate < nextDate
                );
            }).length;

            days.push({
                label: date.toLocaleDateString([], {
                    weekday: 'short',
                }),
                count,
            });
        }

        return days;
    }, [conversations]);

    const maxActivity = Math.max(
        ...weeklyActivity.map((day) => day.count),
        1
    );

    // ==========================================
    // PROPERTY STATES
    // ==========================================

    if (propertiesLoading) {
        return (
            <div className="flex min-h-[350px] items-center justify-center">
                <RefreshCw className="animate-spin text-indigo-600" />
            </div>
        );
    }

    if (!selectedPropertyId) {
        return (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
                <Inbox className="mx-auto text-slate-300" size={35} />

                <h2 className="mt-4 font-semibold text-slate-800">
                    Select a property
                </h2>

                <p className="mt-2 text-sm text-slate-500">
                    Select a property to view its dashboard overview.
                </p>
            </div>
        );
    }

    // ==========================================
    // MAIN UI
    // ==========================================

    return (
        <div className="space-y-7">

            {/* PAGE HEADER */}

            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2">
                        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                            Overview
                        </h1>

                        <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-indigo-600">
                            {role || 'Workspace'}
                        </span>
                    </div>

                    <p className="mt-1 text-sm text-slate-500">
                        Welcome back, {user?.name || 'there'}.
                        Here's what's happening in your workspace.
                    </p>
                </div>

                <button
                    onClick={fetchDashboardData}
                    disabled={loading}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 shadow-sm transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-50"
                >
                    <RefreshCw
                        size={16}
                        className={loading ? 'animate-spin' : ''}
                    />
                    Refresh
                </button>
            </div>

            {/* ERROR */}

            {error && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 p-4">
                    <p className="text-sm text-red-600">
                        {error}
                    </p>

                    <button
                        onClick={fetchDashboardData}
                        className="text-sm font-semibold text-red-700 hover:underline"
                    >
                        Try again
                    </button>
                </div>
            )}

            {/* STATISTICS */}

            {canViewConversations ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

                    <StatCard
                        title="Open Conversations"
                        value={loading ? '—' : stats.total}
                        description="Currently open conversations"
                        icon={MessagesSquare}
                        iconColor="text-indigo-600"
                        iconBackground="bg-indigo-50"
                    />

                    <StatCard
                        title="Unassigned Chats"
                        value={loading ? '—' : stats.unassigned}
                        description="Waiting for an agent"
                        icon={Inbox}
                        iconColor="text-amber-600"
                        iconBackground="bg-amber-50"
                    />

                    <StatCard
                        title={isAdmin ? 'Assigned Chats' : 'My Chats'}
                        value={
                            loading
                                ? '—'
                                : isAdmin
                                  ? stats.assigned
                                  : stats.myChats
                        }
                        description={
                            isAdmin
                                ? 'Assigned to team members'
                                : 'Conversations assigned to you'
                        }
                        icon={MessageSquare}
                        iconColor="text-emerald-600"
                        iconBackground="bg-emerald-50"
                    />

                    <StatCard
                        title="Online Visitors"
                        value={loading ? '—' : stats.onlineVisitors}
                        description="Unique visitors currently online"
                        icon={Users}
                        iconColor="text-sky-600"
                        iconBackground="bg-sky-50"
                    />

                </div>
            ) : (
                <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-800">
                    You don't have permission to view conversation statistics.
                </div>
            )}

            {/* ACTIVITY + TEAM */}

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">

                {/* WEEKLY ACTIVITY */}

                {canViewConversations && (
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm xl:col-span-2">
                        <div className="flex items-center justify-between">
                            <div>
                                <h2 className="font-bold text-slate-900">
                                    Conversation Activity
                                </h2>

                                <p className="mt-1 text-xs text-slate-400">
                                    Conversations with activity over the last 7 days
                                </p>
                            </div>

                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                                <Activity size={19} />
                            </div>
                        </div>

                        <div className="mt-8 flex h-44 items-end justify-between gap-3 px-2">
                            {weeklyActivity.map((day) => (
                                <div
                                    key={day.label}
                                    className="flex h-full flex-1 flex-col items-center justify-end gap-2"
                                >
                                    <span className="text-xs font-semibold text-slate-500">
                                        {loading ? '' : day.count}
                                    </span>

                                    <div className="flex h-full w-full items-end justify-center">
                                        <div
                                            className="w-full max-w-12 rounded-t-lg bg-indigo-500 transition-all duration-500 hover:bg-indigo-600"
                                            style={{
                                                height: loading
                                                    ? '4px'
                                                    : `${Math.max(
                                                          (day.count / maxActivity) * 100,
                                                          day.count > 0 ? 8 : 3
                                                      )}%`,
                                            }}
                                        />
                                    </div>

                                    <span className="text-[11px] font-medium text-slate-400">
                                        {day.label}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* TEAM OVERVIEW */}

                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between">
                        <div>
                            <h2 className="font-bold text-slate-900">
                                Team Overview
                            </h2>

                            <p className="mt-1 text-xs text-slate-400">
                                Active team members
                            </p>
                        </div>

                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                            <Users size={19} />
                        </div>
                    </div>

                    <div className="mt-5 flex items-center justify-between rounded-xl bg-slate-50 p-3">
                        <span className="text-sm text-slate-500">
                            Active members
                        </span>

                        <span className="text-lg font-bold text-slate-900">
                            {loading ? '—' : activeTeamCount}
                        </span>
                    </div>

                    <div className="mt-4 space-y-4">
                        {loading ? (
                            <p className="text-sm text-slate-400">
                                Loading team...
                            </p>
                        ) : teamMembers.length === 0 ? (
                            <p className="py-5 text-center text-sm text-slate-400">
                                No active agents found.
                            </p>
                        ) : (
                            teamMembers.map((agent) => (
                                <div
                                    key={agent.userId || agent._id}
                                    className="flex items-center gap-3"
                                >
                                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-600">
                                        {getInitials(agent.name)}
                                    </div>

                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-semibold text-slate-700">
                                            {agent.name || 'Team member'}
                                        </p>

                                        <p className="text-xs text-slate-400">
                                            {agent.role || 'Agent'}
                                        </p>
                                    </div>

                                    <Circle
                                        size={9}
                                        className="fill-emerald-500 text-emerald-500"
                                    />
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </div>

            {/* RECENT CONVERSATIONS */}

            {canViewConversations && (
                <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">

                    <div className="flex items-center justify-between border-b border-slate-100 px-5 py-5">
                        <div>
                            <h2 className="font-bold text-slate-900">
                                Recent Conversations
                            </h2>

                            <p className="mt-1 text-xs text-slate-400">
                                Latest visitor conversations
                            </p>
                        </div>

                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                            <Clock size={19} />
                        </div>
                    </div>

                    {loading ? (
                        <div className="p-6 text-sm text-slate-400">
                            Loading conversations...
                        </div>
                    ) : recentConversations.length === 0 ? (
                        <div className="px-5 py-12 text-center">
                            <MessageSquare
                                size={30}
                                className="mx-auto text-slate-300"
                            />

                            <p className="mt-3 text-sm font-semibold text-slate-700">
                                No conversations yet
                            </p>

                            <p className="mt-1 text-xs text-slate-400">
                                New visitor conversations will appear here.
                            </p>
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {recentConversations.map((conversation) => {
                                const visitor = conversation.visitor || {};
                                const assignedAgent =
                                    conversation.assignedAgent;

                                return (
                                    <div
                                        key={conversation._id}
                                        className="flex flex-wrap items-center gap-3 px-5 py-4 transition hover:bg-slate-50"
                                    >
                                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-600">
                                            {getInitials(visitor.name)}
                                        </div>

                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-semibold text-slate-800">
                                                {visitor.name ||
                                                    'Anonymous visitor'}
                                            </p>

                                            <p className="mt-1 truncate text-xs text-slate-500">
                                                {conversation.lastMessage ||
                                                    'No messages yet'}
                                            </p>
                                        </div>

                                        <div className="text-right">
                                            <span
                                                className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                                                    assignedAgent
                                                        ? 'bg-indigo-50 text-indigo-600'
                                                        : 'bg-amber-50 text-amber-700'
                                                }`}
                                            >
                                                {assignedAgent
                                                    ? `Assigned: ${assignedAgent.name || 'Agent'}`
                                                    : 'Unassigned'}
                                            </span>

                                            <p className="mt-1.5 text-[10px] text-slate-400">
                                                {formatTime(
                                                    conversation.lastMessageAt ||
                                                    conversation.createdAt
                                                )}
                                            </p>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {/* FOOTER */}

            <div className="flex items-center gap-2 px-1 text-xs text-slate-400">
                <ArrowUpRight size={14} />
                Dashboard data belongs to your currently selected property.
            </div>

        </div>
    );
};

export default DashboardPage;
