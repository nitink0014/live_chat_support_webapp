
import { useEffect, useMemo, useState } from 'react';
import {
    Search,
    MoreHorizontal,
    Monitor,
    Smartphone,
    Tablet,
    Circle,
    RefreshCw,
    Globe,
} from 'lucide-react';
import { useProperty } from '../../context/PropertyContext';
import api from '../../services/api';
import { connectAgentSocket } from '../../services/socket';

const getInitials = (name) => {
    if (!name) return 'V';

    return name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join('');
};

const formatLastSeen = (date) => {
    if (!date) return 'Unknown';

    const lastSeen = new Date(date);

    if (Number.isNaN(lastSeen.getTime())) return 'Unknown';

    return lastSeen.toLocaleString();
};

const VisitorsPage = () => {
    const { selectedPropertyId, propertiesLoading } = useProperty();

    const [visitors, setVisitors] = useState([]);
    const [search, setSearch] = useState('');
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState('');

    const fetchVisitors = async (isRefresh = false) => {
        try {
            if (isRefresh) {
                setRefreshing(true);
            } else {
                setLoading(true);
            }

            setError('');

            const response = await api.get('/visitors');

            const visitorList =
                response.data?.visitors ||
                response.data?.data?.visitors ||
                [];

            setVisitors(visitorList);
        } catch (err) {
            console.error('Fetch visitors error:', err);

            setError(
                err.response?.data?.message ||
                'Unable to load visitors. Please try again.'
            );
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    // Fetch visitors when the selected property changes.
    useEffect(() => {
        if (propertiesLoading) return;

        if (!selectedPropertyId) {
            setLoading(false);
            setError('Please select a property before viewing visitors.');
            setVisitors([]);
            return;
        }

        fetchVisitors();
    }, [propertiesLoading, selectedPropertyId]);

    // Listen for real-time visitor online/offline changes.
    useEffect(() => {
        if (propertiesLoading || !selectedPropertyId) return;

        const socket = connectAgentSocket(selectedPropertyId);

        const handleVisitorStatus = (data) => {
            if (!data?.visitorMongoId && !data?.visitorId) return;

            setVisitors((previousVisitors) =>
                previousVisitors.map((visitor) => {
                    const isMatchingVisitor =
                        (data.visitorMongoId &&
                            visitor._id === data.visitorMongoId) ||
                        (data.visitorId &&
                            visitor.visitorId === data.visitorId);

                    if (!isMatchingVisitor) return visitor;

                    return {
                        ...visitor,
                        isOnline: data.isOnline,
                        lastSeen: data.lastSeen || visitor.lastSeen,
                        currentPage: data.currentPage || visitor.currentPage,
                    };
                })
            );
        };

        socket.on('visitor:status', handleVisitorStatus);

        return () => {
            socket.off('visitor:status', handleVisitorStatus);
        };
    }, [propertiesLoading, selectedPropertyId]);

    const filteredVisitors = useMemo(() => {
        return visitors.filter((visitor) => {
            const searchValue = search.toLowerCase();

            return [
                visitor.name,
                visitor.email,
                visitor.visitorId,
                visitor.currentPage,
                visitor.browserName,
                visitor.device,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(searchValue);
        });
    }, [visitors, search]);

    const onlineVisitors = visitors.filter(
        (visitor) => visitor.isOnline
    ).length;

    const offlineVisitors = visitors.length - onlineVisitors;

    const getDeviceIcon = (device) => {
        switch (device?.toLowerCase()) {
            case 'mobile':
                return <Smartphone size={16} />;

            case 'tablet':
                return <Tablet size={16} />;

            default:
                return <Monitor size={16} />;
        }
    };

    return (
        <div className="mx-auto max-w-7xl space-y-6">

            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">
                        Visitors
                    </h1>

                    <p className="mt-1 text-sm text-slate-500">
                        Monitor visitors currently browsing your websites.
                    </p>
                </div>

                <button
                    onClick={() => fetchVisitors(true)}
                    disabled={loading || refreshing}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                    <RefreshCw
                        size={16}
                        className={refreshing ? 'animate-spin' : ''}
                    />
                    Refresh
                </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <p className="text-sm text-slate-500">Total Visitors</p>
                    <p className="mt-2 text-2xl font-bold text-slate-900">
                        {loading ? '...' : visitors.length}
                    </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <p className="text-sm text-slate-500">Currently Online</p>
                    <p className="mt-2 text-2xl font-bold text-emerald-600">
                        {loading ? '...' : onlineVisitors}
                    </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <p className="text-sm text-slate-500">Currently Offline</p>
                    <p className="mt-2 text-2xl font-bold text-slate-900">
                        {loading ? '...' : offlineVisitors}
                    </p>
                </div>

            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">

                <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center">

                    <div>
                        <h2 className="font-semibold text-slate-900">
                            All Visitors
                        </h2>

                        <p className="mt-1 text-xs text-slate-500">
                            Real visitor activity from your website
                        </p>
                    </div>

                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                        <Search size={16} className="text-slate-400" />

                        <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search visitors..."
                            className="w-full text-sm outline-none sm:w-56"
                        />
                    </div>

                </div>

                {error && (
                    <div className="m-5 rounded-lg border border-red-200 bg-red-50 p-4">
                        <p className="text-sm text-red-600">{error}</p>

                        <button
                            onClick={() => fetchVisitors()}
                            className="mt-2 text-sm font-medium text-red-700 underline"
                        >
                            Try again
                        </button>
                    </div>
                )}

                <div className="overflow-x-auto">
                    <table className="w-full min-w-[850px] text-left">

                        <thead className="bg-slate-50 text-xs text-slate-500">
                            <tr>
                                <th className="px-5 py-3 font-medium">Visitor</th>
                                <th className="px-5 py-3 font-medium">Current Page</th>
                                <th className="px-5 py-3 font-medium">Device</th>
                                <th className="px-5 py-3 font-medium">Status</th>
                                <th className="px-5 py-3 font-medium">Last Seen</th>
                                <th className="px-5 py-3"></th>
                            </tr>
                        </thead>

                        <tbody className="divide-y divide-slate-100">

                            {loading ? (
                                <tr>
                                    <td colSpan="6" className="p-10 text-center text-sm text-slate-500">
                                        Loading visitors...
                                    </td>
                                </tr>
                            ) : error ? (
                                <tr>
                                    <td colSpan="6" className="p-10 text-center text-sm text-slate-500">
                                        Unable to display visitors.
                                    </td>
                                </tr>
                            ) : filteredVisitors.length === 0 ? (
                                <tr>
                                    <td colSpan="6" className="p-10 text-center">
                                        <Globe size={28} className="mx-auto mb-3 text-slate-300" />

                                        <p className="text-sm font-medium text-slate-700">
                                            No visitors found
                                        </p>

                                        <p className="mt-1 text-xs text-slate-400">
                                            Visitors will appear here when they visit your website.
                                        </p>
                                    </td>
                                </tr>
                            ) : (
                                filteredVisitors.map((visitor) => (
                                    <tr key={visitor._id} className="hover:bg-slate-50">

                                        <td className="px-5 py-4">
                                            <div className="flex items-center gap-3">
                                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">
                                                    {getInitials(visitor.name)}
                                                </div>

                                                <div>
                                                    <p className="text-sm font-semibold text-slate-800">
                                                        {visitor.name || 'Anonymous visitor'}
                                                    </p>

                                                    <p className="text-xs text-slate-400">
                                                        {visitor.email || visitor.visitorId}
                                                    </p>
                                                </div>
                                            </div>
                                        </td>

                                        <td className="px-5 py-4">
                                            <p
                                                className="max-w-[220px] truncate text-sm text-slate-600"
                                                title={visitor.currentPage || ''}
                                            >
                                                {visitor.currentPage || 'Unknown'}
                                            </p>
                                        </td>

                                        <td className="px-5 py-4">
                                            <div className="flex items-center gap-2 text-sm text-slate-600">
                                                {getDeviceIcon(visitor.device)}

                                                <div>
                                                    <p className="capitalize">
                                                        {visitor.device || 'Unknown'}
                                                    </p>

                                                    <p className="text-xs text-slate-400">
                                                        {visitor.browserName || 'Unknown browser'}
                                                    </p>
                                                </div>
                                            </div>
                                        </td>

                                        <td className="px-5 py-4">
                                            <span
                                                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                                                    visitor.isOnline
                                                        ? 'text-emerald-600'
                                                        : 'text-slate-400'
                                                }`}
                                            >
                                                <Circle size={7} fill="currentColor" />

                                                {visitor.isOnline ? 'Online' : 'Offline'}
                                            </span>
                                        </td>

                                        <td className="px-5 py-4 text-xs text-slate-500">
                                            {formatLastSeen(visitor.lastSeen)}
                                        </td>

                                        <td className="px-5 py-4">
                                            <button
                                                type="button"
                                                title="More options"
                                                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
                                            >
                                                <MoreHorizontal size={18} />
                                            </button>
                                        </td>

                                    </tr>
                                ))
                            )}

                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

export default VisitorsPage;
