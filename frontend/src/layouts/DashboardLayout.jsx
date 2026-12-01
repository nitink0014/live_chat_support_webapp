
import {
    useState,
    useEffect,
    useCallback,
} from 'react';

import {
    NavLink,
    Outlet,
    useNavigate,
    useLocation,
} from 'react-router-dom';

import {
    LayoutDashboard,
    MessageSquare,
    Users,
    UserRoundCog,
    Globe,
    Settings,
    Bell,
    BellRing,
    Search,
    Menu,
    X,
    Headset,
    ChevronDown,
    LogOut,
    Loader2,
    Building2,
    AlertCircle,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext';
import { useProperty } from '../context/PropertyContext';

import {
    connectAgentSocket,
    disconnectAgentSocket,
} from '../services/socket';

import {
    subscribeToPushNotifications,
    unsubscribeFromPushNotifications,
    getPushSubscriptionStatus,
} from '../services/pushNotificationService.js';

// ==========================================
// NAVIGATION
// ==========================================

const navigation = [
    {
        title: 'WORKSPACE',
        items: [
            {
                name: 'Overview',
                path: '/dashboard',
                icon: LayoutDashboard,
            },
            {
                name: 'Inbox',
                path: '/inbox',
                icon: MessageSquare,
            },
            {
                name: 'Visitors',
                path: '/visitors',
                icon: Users,
            },
        ],
    },
    {
        title: 'MANAGEMENT',
        items: [
            {
                name: 'Team Members',
                path: '/agents',
                icon: UserRoundCog,
            },
            {
                name: 'Properties',
                path: '/properties',
                icon: Globe,
            },
        ],
    },
];

// ==========================================
// HELPERS
// ==========================================

const getInitials = (name = '') => {
    return (
        name
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((word) => word[0].toUpperCase())
            .join('') || 'U'
    );
};

const getPageTitle = (pathname) => {
    const allItems = navigation.flatMap(
        (group) => group.items
    );

    const currentItem = allItems.find(
        (item) => item.path === pathname
    );

    if (currentItem) return currentItem.name;

    if (pathname === '/settings') return 'Settings';

    return 'Dashboard';
};

const getDeviceType = () => {
    const userAgent = navigator.userAgent;

    if (/iPad|Tablet/i.test(userAgent)) {
        return 'tablet';
    }

    if (/Android|iPhone|iPod|Mobile/i.test(userAgent)) {
        return 'mobile';
    }

    return 'desktop';
};

const getBrowserName = () => {
    const userAgent = navigator.userAgent;

    if (userAgent.includes('Edg/')) return 'Edge';
    if (userAgent.includes('Firefox/')) return 'Firefox';
    if (userAgent.includes('Chrome/')) return 'Chrome';
    if (userAgent.includes('Safari/')) return 'Safari';

    return 'Unknown';
};

// ==========================================
// DASHBOARD LAYOUT
// ==========================================

const DashboardLayout = () => {
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);

    // Browser push notification states.
    const [notificationLoading, setNotificationLoading] =
        useState(false);

    const [notificationsEnabled, setNotificationsEnabled] =
        useState(false);

    const [notificationSupported, setNotificationSupported] =
        useState(true);

    const [notificationMessage, setNotificationMessage] =
        useState('');

    // In-app notification states.
    const [inAppNotifications, setInAppNotifications] =
        useState([]);

    const [notificationDropdownOpen, setNotificationDropdownOpen] =
        useState(false);

    const { user, logout } = useAuth();

    const {
        properties,
        selectedProperty,
        selectProperty,
        propertiesLoading,
        propertiesError,
        organizationName,
        role,
    } = useProperty();

    const navigate = useNavigate();
    const location = useLocation();

    const userName = user?.name || 'User';
    const userEmail = user?.email || '';
    const userInitials = getInitials(userName);

    const pageTitle = getPageTitle(location.pathname);

    // Count unread notifications.
    const unreadNotificationCount =
        inAppNotifications.filter(
            (notification) => !notification.read
        ).length;

    // ======================================
    // AGENT SOCKET CONNECTION
    // ======================================

    useEffect(() => {
        const propertyId = selectedProperty?.propertyId;

        if (!propertyId) {
            setInAppNotifications([]);
            return;
        }

        let agentSocket;

        try {
            agentSocket = connectAgentSocket(propertyId);
        } catch (error) {
            console.error(
                'Agent socket connection error:',
                error
            );

            return;
        }

        // Socket connection debugging.
        const handleSocketConnect = () => {
            console.log(
                'Agent socket connected:',
                agentSocket.id
            );

            console.log(
                'Connected property:',
                propertyId
            );
        };

        const handleSocketConnectError = (error) => {
            console.error(
                'Agent socket connection failed:',
                error.message
            );
        };

        // Receive visitor message notifications.
        const handleVisitorNotification = (data) => {
            console.log(
                'Visitor notification received:',
                data
            );

            if (!data?.conversationId) {
                console.warn(
                    'Notification missing conversationId:',
                    data
                );

                return;
            }

            const currentUserId = String(
                user?._id || user?.id || ''
            );

            const currentRole = String(
                role || ''
            ).toLowerCase();

            const assignedAgentId = String(
                data.assignedAgentId || ''
            );

            // Regular agents should only receive notifications
            // for conversations assigned to them.
            //
            // Admins can receive notifications for all
            // assigned conversations in their property.
            if (
                data.isAssigned &&
                assignedAgentId &&
                currentRole !== 'admin' &&
                assignedAgentId !== currentUserId
            ) {
                return;
            }

            // Backend sends assigned message data inside
            // data.message, while unassigned notifications
            // may contain only conversation metadata.
            const messageContent =
                data.message?.content ||
                data.content ||
                'A visitor has sent a new message.';

            const messageCreatedAt =
                data.message?.createdAt ||
                data.createdAt ||
                new Date().toISOString();

            const notification = {
                id: `${data.conversationId}-${Date.now()}`,

                conversationId: data.conversationId,

                title:
                    data.visitorName ||
                    'New visitor message',

                message: messageContent,

                createdAt: messageCreatedAt,

                read: false,
            };

            setInAppNotifications((previous) => {
                // Prevent duplicate unread notifications
                // for the same conversation.
                const alreadyExists = previous.some(
                    (item) =>
                        String(item.conversationId) ===
                            String(data.conversationId) &&
                        !item.read
                );

                if (alreadyExists) {
                    return previous;
                }

                return [
                    notification,
                    ...previous,
                ].slice(0, 30);
            });
        };

        agentSocket.on(
            'connect',
            handleSocketConnect
        );

        agentSocket.on(
            'connect_error',
            handleSocketConnectError
        );

        agentSocket.on(
            'notification:visitor-message',
            handleVisitorNotification
        );

        // Handle an already-connected socket.
        if (agentSocket.connected) {
            handleSocketConnect();
        }

        return () => {
            agentSocket.off(
                'connect',
                handleSocketConnect
            );

            agentSocket.off(
                'connect_error',
                handleSocketConnectError
            );

            agentSocket.off(
                'notification:visitor-message',
                handleVisitorNotification
            );

            disconnectAgentSocket();
        };

    }, [
        selectedProperty?.propertyId,
        user?._id,
        user?.id,
        role,
    ]);

    // ======================================
    // NOTIFICATION CLICK
    // ======================================

    const handleNotificationClick = (notification) => {
        setInAppNotifications((previous) =>
            previous.map((item) =>
                item.id === notification.id
                    ? { ...item, read: true }
                    : item
            )
        );

        setNotificationDropdownOpen(false);

        if (notification.conversationId) {
            navigate(
                `/inbox?conversationId=${encodeURIComponent(
                    notification.conversationId
                )}`
            );
        } else {
            navigate('/inbox');
        }
    };

    // ======================================
    // MARK ALL NOTIFICATIONS READ
    // ======================================

    const handleMarkAllNotificationsRead = () => {
        setInAppNotifications((previous) =>
            previous.map((item) => ({
                ...item,
                read: true,
            }))
        );
    };

    // ======================================
    // LOGOUT
    // ======================================

    const handleLogout = async () => {
        if (loggingOut) return;

        try {
            setLoggingOut(true);

            await logout();

            navigate('/login', {
                replace: true,
            });

        } catch (error) {
            console.error('Logout failed:', error);

            navigate('/login', {
                replace: true,
            });

        } finally {
            setLoggingOut(false);
        }
    };

    // ======================================
    // PROPERTY CHANGE
    // ======================================

    const handlePropertyChange = (event) => {
        const propertyId = event.target.value;

        if (propertyId) {
            selectProperty(propertyId);
            setNotificationMessage('');
        }
    };

    // ======================================
    // CHECK PUSH NOTIFICATION STATUS
    // ======================================

    const checkNotificationStatus = useCallback(async () => {
        try {
            const status =
                await getPushSubscriptionStatus();

            setNotificationSupported(status.supported);

            setNotificationsEnabled(
                status.supported &&
                status.permission === 'granted' &&
                status.subscribed
            );

        } catch (error) {
            console.error(
                'Notification status error:',
                error
            );

            setNotificationsEnabled(false);
        }
    }, []);

    useEffect(() => {
        if (!selectedProperty?.propertyId) {
            setNotificationsEnabled(false);
            return;
        }

        checkNotificationStatus();

    }, [
        selectedProperty?.propertyId,
        checkNotificationStatus,
    ]);

    // ======================================
    // ENABLE PUSH NOTIFICATIONS
    // ======================================

    const handleEnableNotifications = async () => {
        if (notificationLoading) return;

        if (!selectedProperty?.propertyId) {
            setNotificationMessage(
                'Please select a property first.'
            );

            return;
        }

        try {
            setNotificationLoading(true);
            setNotificationMessage('');

            await subscribeToPushNotifications({
                deviceType: getDeviceType(),
                browser: getBrowserName(),
            });

            setNotificationsEnabled(true);

            setNotificationMessage(
                'Notifications enabled successfully.'
            );

        } catch (error) {
            console.error(
                'Enable notifications error:',
                error
            );

            setNotificationMessage(
                error.response?.data?.message ||
                error.message ||
                'Unable to enable notifications.'
            );

            await checkNotificationStatus();

        } finally {
            setNotificationLoading(false);
        }
    };

    // ======================================
    // DISABLE PUSH NOTIFICATIONS
    // ======================================

    const handleDisableNotifications = async () => {
        if (notificationLoading) return;

        try {
            setNotificationLoading(true);
            setNotificationMessage('');

            await unsubscribeFromPushNotifications();

            setNotificationsEnabled(false);

            setNotificationMessage(
                'Notifications disabled successfully.'
            );

        } catch (error) {
            console.error(
                'Disable notification error:',
                error
            );

            setNotificationMessage(
                error.response?.data?.message ||
                error.message ||
                'Unable to disable notifications.'
            );

        } finally {
            setNotificationLoading(false);
        }
    };

    // ======================================
    // MAIN UI
    // ======================================

    return (
        <div className="min-h-screen bg-slate-50">

            {/* MOBILE OVERLAY */}

            {sidebarOpen && (
                <div
                    className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
                    onClick={() => setSidebarOpen(false)}
                />
            )}

            {/* SIDEBAR */}

            <aside
                className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-slate-950 text-white transition-transform duration-300 lg:translate-x-0 ${
                    sidebarOpen
                        ? 'translate-x-0'
                        : '-translate-x-full'
                }`}
            >
                <div className="flex h-16 items-center justify-between border-b border-white/10 px-6">
                    <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500">
                            <Headset size={21} />
                        </div>

                        <span className="text-lg font-bold tracking-tight">
                            Chat Support
                        </span>
                    </div>

                    <button
                        onClick={() => setSidebarOpen(false)}
                        className="text-slate-400 hover:text-white lg:hidden"
                        aria-label="Close sidebar"
                    >
                        <X size={21} />
                    </button>
                </div>

                {/* ORGANIZATION AND PROPERTY */}

                <div className="border-b border-white/10 px-4 py-4">
                    <div className="rounded-xl bg-white/5 p-3">
                        <div className="mb-3 flex items-center gap-2">
                            <Building2
                                size={16}
                                className="text-indigo-400"
                            />

                            <div className="min-w-0">
                                <p className="text-[10px] font-bold tracking-wider text-slate-400">
                                    ORGANIZATION
                                </p>

                                <p className="truncate text-sm font-semibold text-white">
                                    {organizationName || 'Loading workspace...'}
                                </p>
                            </div>
                        </div>

                        <label
                            htmlFor="property-selector"
                            className="mb-1.5 block text-xs font-medium text-slate-400"
                        >
                            Current property
                        </label>

                        <div className="relative">
                            <select
                                id="property-selector"
                                value={selectedProperty?.propertyId || ''}
                                onChange={handlePropertyChange}
                                disabled={
                                    propertiesLoading ||
                                    properties.length === 0
                                }
                                className="w-full appearance-none rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 pr-9 text-sm font-medium text-white outline-none transition hover:bg-slate-800 focus:border-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {propertiesLoading && (
                                    <option value="">
                                        Loading properties...
                                    </option>
                                )}

                                {!propertiesLoading &&
                                    properties.length === 0 && (
                                        <option value="">
                                            No properties available
                                        </option>
                                    )}

                                {properties.map((property) => (
                                    <option
                                        key={property.propertyId}
                                        value={property.propertyId}
                                        className="bg-slate-900 text-white"
                                    >
                                        {property.propertyName}
                                    </option>
                                ))}
                            </select>

                            <ChevronDown
                                size={16}
                                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                            />
                        </div>

                        {propertiesError && (
                            <div className="mt-2 flex items-start gap-1.5 text-xs text-rose-400">
                                <AlertCircle
                                    size={14}
                                    className="mt-0.5 shrink-0"
                                />

                                <span>{propertiesError}</span>
                            </div>
                        )}

                        {selectedProperty && (
                            <div className="mt-3 flex items-center justify-between">
                                <span className="text-xs text-slate-400">
                                    Your role
                                </span>

                                <span className="rounded-md bg-indigo-500/15 px-2 py-1 text-[11px] font-semibold capitalize text-indigo-300">
                                    {role || 'Member'}
                                </span>
                            </div>
                        )}
                    </div>
                </div>

                {/* NAVIGATION */}

                <nav className="flex-1 space-y-7 overflow-y-auto px-4 py-6">
                    {navigation.map((group) => (
                        <div key={group.title}>
                            <p className="mb-3 px-3 text-[10px] font-bold tracking-[0.16em] text-slate-500">
                                {group.title}
                            </p>

                            <div className="space-y-1">
                                {group.items.map((item) => {
                                    const Icon = item.icon;

                                    return (
                                        <NavLink
                                            key={item.path}
                                            to={item.path}
                                            onClick={() => setSidebarOpen(false)}
                                            className={({ isActive }) =>
                                                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                                                    isActive
                                                        ? 'bg-indigo-500 text-white shadow-lg shadow-indigo-950/30'
                                                        : 'text-slate-400 hover:bg-white/5 hover:text-white'
                                                }`
                                            }
                                        >
                                            <Icon size={18} />

                                            <span>{item.name}</span>

                                            {item.name === 'Inbox' &&
                                                unreadNotificationCount > 0 && (
                                                    <span
                                                        className="ml-auto h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500"
                                                        aria-label={`${unreadNotificationCount} unread notifications`}
                                                        title={`${unreadNotificationCount} unread notifications`}
                                                    />
                                                )}
                                        </NavLink>
                                    );
                                })}
                            </div>
                        </div>
                    ))}

                    <div>
                        <p className="mb-3 px-3 text-[10px] font-bold tracking-[0.16em] text-slate-500">
                            PREFERENCES
                        </p>

                        <NavLink
                            to="/settings"
                            onClick={() => setSidebarOpen(false)}
                            className={({ isActive }) =>
                                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                                    isActive
                                        ? 'bg-indigo-500 text-white'
                                        : 'text-slate-400 hover:bg-white/5 hover:text-white'
                                }`
                            }
                        >
                            <Settings size={18} />
                            Settings
                        </NavLink>
                    </div>
                </nav>

                {/* USER PROFILE */}

                <div className="border-t border-white/10 p-4">
                    <div className="rounded-xl bg-white/5 p-3">
                        <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-sm font-bold text-indigo-300">
                                {userInitials}
                            </div>

                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold">
                                    {userName}
                                </p>

                                <p className="truncate text-xs text-slate-400">
                                    {userEmail}
                                </p>
                            </div>
                        </div>

                        <button
                            onClick={handleLogout}
                            disabled={loggingOut}
                            className="mt-3 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-400 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {loggingOut ? (
                                <Loader2
                                    size={17}
                                    className="animate-spin"
                                />
                            ) : (
                                <LogOut size={17} />
                            )}

                            {loggingOut ? 'Signing out...' : 'Sign out'}
                        </button>
                    </div>
                </div>
            </aside>

            {/* MAIN AREA */}

            <div className="min-h-screen lg:pl-64">

                {/* TOPBAR */}

                <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6 lg:px-8">
                    <div className="flex items-center gap-3">
                        <button
                            onClick={() => setSidebarOpen(true)}
                            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
                            aria-label="Open sidebar"
                        >
                            <Menu size={21} />
                        </button>

                        <div className="hidden items-center gap-2 text-sm text-slate-400 sm:flex">
                            <span>Workspace</span>
                            <span>/</span>

                            <span className="font-semibold text-slate-800">
                                {pageTitle}
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">

                        {/* SEARCH */}

                        <div className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 md:flex">
                            <Search
                                size={16}
                                className="text-slate-400"
                            />

                            <input
                                placeholder="Search anything..."
                                className="w-40 bg-transparent text-sm outline-none placeholder:text-slate-400"
                            />

                            <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-400">
                                Ctrl K
                            </span>
                        </div>

                        {/* IN-APP NOTIFICATIONS */}

                        <div className="relative">
                            <button
                                type="button"
                                onClick={() =>
                                    setNotificationDropdownOpen(
                                        (open) => !open
                                    )
                                }
                                className="relative rounded-lg border border-slate-200 bg-white p-2.5 text-slate-600 transition hover:bg-slate-50"
                                aria-label="Open in-app notifications"
                                title="Notifications"
                            >
                                <Bell size={19} />

                                {unreadNotificationCount > 0 && (
                                    <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                                        {unreadNotificationCount > 99
                                            ? '99+'
                                            : unreadNotificationCount}
                                    </span>
                                )}
                            </button>

                            {notificationDropdownOpen && (
                                <>
                                    <button
                                        type="button"
                                        aria-label="Close notifications"
                                        className="fixed inset-0 z-40 cursor-default"
                                        onClick={() =>
                                            setNotificationDropdownOpen(false)
                                        }
                                    />

                                    <div className="absolute right-0 z-50 mt-3 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:w-96">

                                        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                                            <div>
                                                <h3 className="text-sm font-bold text-slate-800">
                                                    Notifications
                                                </h3>

                                                <p className="text-xs text-slate-500">
                                                    {unreadNotificationCount} unread
                                                </p>
                                            </div>

                                            {unreadNotificationCount > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={handleMarkAllNotificationsRead}
                                                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                                                >
                                                    Mark all read
                                                </button>
                                            )}
                                        </div>

                                        <div className="max-h-96 overflow-y-auto">
                                            {inAppNotifications.length === 0 ? (
                                                <div className="px-4 py-10 text-center">
                                                    <Bell
                                                        size={25}
                                                        className="mx-auto mb-2 text-slate-300"
                                                    />

                                                    <p className="text-sm font-medium text-slate-600">
                                                        No notifications yet
                                                    </p>

                                                    <p className="mt-1 text-xs text-slate-400">
                                                        New visitor messages will appear here.
                                                    </p>
                                                </div>
                                            ) : (
                                                inAppNotifications.map(
                                                    (notification) => (
                                                        <button
                                                            key={notification.id}
                                                            type="button"
                                                            onClick={() =>
                                                                handleNotificationClick(
                                                                    notification
                                                                )
                                                            }
                                                            className={`flex w-full gap-3 border-b border-slate-100 px-4 py-3 text-left transition hover:bg-slate-50 ${
                                                                !notification.read
                                                                    ? 'bg-indigo-50/50'
                                                                    : 'bg-white'
                                                            }`}
                                                        >
                                                            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
                                                                <MessageSquare size={17} />
                                                            </div>

                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex items-center justify-between gap-2">
                                                                    <p className="text-sm font-semibold text-slate-800">
                                                                        {notification.title}
                                                                    </p>

                                                                    {!notification.read && (
                                                                        <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
                                                                    )}
                                                                </div>

                                                                <p className="mt-1 break-words text-xs text-slate-600">
                                                                    {notification.message}
                                                                </p>

                                                                <p className="mt-1 text-[10px] text-slate-400">
                                                                    {new Date(
                                                                        notification.createdAt
                                                                    ).toLocaleString()}
                                                                </p>
                                                            </div>
                                                        </button>
                                                    )
                                                )
                                            )}
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => {
                                                setNotificationDropdownOpen(false);
                                                navigate('/inbox');
                                            }}
                                            className="w-full border-t border-slate-100 px-4 py-3 text-center text-xs font-semibold text-indigo-600 hover:bg-slate-50"
                                        >
                                            Open Inbox
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>

                        {/* BROWSER PUSH NOTIFICATIONS */}

                        <button
                            type="button"
                            onClick={
                                notificationsEnabled
                                    ? handleDisableNotifications
                                    : handleEnableNotifications
                            }
                            disabled={
                                notificationLoading ||
                                !notificationSupported ||
                                !selectedProperty
                            }
                            title={
                                !notificationSupported
                                    ? 'Notifications are not supported by this browser.'
                                    : notificationsEnabled
                                        ? 'Disable push notifications'
                                        : 'Enable push notifications'
                            }
                            aria-label={
                                notificationsEnabled
                                    ? 'Disable push notifications'
                                    : 'Enable push notifications'
                            }
                            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                notificationsEnabled
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                    : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                            }`}
                        >
                            {notificationLoading ? (
                                <Loader2
                                    size={17}
                                    className="animate-spin"
                                />
                            ) : notificationsEnabled ? (
                                <BellRing size={17} />
                            ) : (
                                <Bell size={17} />
                            )}

                            <span className="hidden sm:inline">
                                {notificationLoading
                                    ? 'Please wait...'
                                    : notificationsEnabled
                                        ? 'Alerts enabled'
                                        : 'Enable alerts'}
                            </span>
                        </button>

                        {/* USER */}

                        <div className="hidden h-8 w-px bg-slate-200 sm:block" />

                        <div className="flex items-center gap-2">
                            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
                                {userInitials}
                            </div>

                            <div className="hidden sm:block">
                                <p className="text-sm font-semibold text-slate-800">
                                    {userName}
                                </p>

                                <p className="text-xs text-slate-400">
                                    {role
                                        ? `${role.charAt(0).toUpperCase()}${role.slice(1)} account`
                                        : userEmail}
                                </p>
                            </div>
                        </div>
                    </div>
                </header>

                {/* PUSH NOTIFICATION FEEDBACK */}

                {notificationMessage && (
                    <div
                        role="status"
                        className="border-b border-slate-200 bg-white px-4 py-2 text-center text-xs text-slate-600 sm:px-6 lg:px-8"
                    >
                        {notificationMessage}
                    </div>
                )}

                {/* PAGE CONTENT */}

                <main className="p-4 sm:p-6 lg:p-8">
                    <Outlet />
                </main>
            </div>
        </div>
    );
};

export default DashboardLayout;
