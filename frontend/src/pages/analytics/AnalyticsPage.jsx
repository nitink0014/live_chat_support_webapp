
import {
    MessageSquare,
    Clock3,
    CheckCircle2,
    Users,
    TrendingUp,
    TrendingDown,
} from 'lucide-react';

const stats = [
    {
        title: 'Total Conversations',
        value: '1,248',
        change: '+12.8%',
        icon: MessageSquare,
        color: 'bg-indigo-50 text-indigo-600',
    },
    {
        title: 'Average Response Time',
        value: '2m 34s',
        change: '-8.2%',
        icon: Clock3,
        color: 'bg-amber-50 text-amber-600',
    },
    {
        title: 'Resolution Rate',
        value: '94.5%',
        change: '+4.6%',
        icon: CheckCircle2,
        color: 'bg-emerald-50 text-emerald-600',
    },
    {
        title: 'Customer Satisfaction',
        value: '96.2%',
        change: '+2.4%',
        icon: Users,
        color: 'bg-violet-50 text-violet-600',
    },
];

const weeklyData = [
    { day: 'Mon', conversations: 45, resolved: 35 },
    { day: 'Tue', conversations: 65, resolved: 50 },
    { day: 'Wed', conversations: 52, resolved: 43 },
    { day: 'Thu', conversations: 80, resolved: 68 },
    { day: 'Fri', conversations: 60, resolved: 48 },
    { day: 'Sat', conversations: 90, resolved: 78 },
    { day: 'Sun', conversations: 72, resolved: 61 },
];

const AnalyticsPage = () => {
    return (
        <div className="mx-auto max-w-7xl space-y-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Analytics</h1>
                    <p className="mt-1 text-sm text-slate-500">
                        Understand your customer support performance.
                    </p>
                </div>

                <select className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700 outline-none focus:border-indigo-400">
                    <option>Last 7 days</option>
                    <option>Last 30 days</option>
                    <option>Last 90 days</option>
                </select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {stats.map((stat) => {
                    const Icon = stat.icon;

                    return (
                        <div key={stat.title} className="rounded-xl border border-slate-200 bg-white p-5">
                            <div className="flex items-center justify-between">
                                <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${stat.color}`}>
                                    <Icon size={20} />
                                </div>

                                <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600">
                                    {stat.change.startsWith('+') ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                                    {stat.change}
                                </span>
                            </div>

                            <p className="mt-4 text-sm text-slate-500">{stat.title}</p>
                            <p className="mt-1 text-2xl font-bold text-slate-900">{stat.value}</p>
                            <p className="mt-2 text-xs text-slate-400">Compared to previous period</p>
                        </div>
                    );
                })}
            </div>

            <div className="grid gap-6 xl:grid-cols-3">
                {/* Conversation Chart */}
                <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-2">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div>
                            <h2 className="font-semibold text-slate-900">Conversation Activity</h2>
                            <p className="mt-1 text-xs text-slate-500">Conversations received and resolved</p>
                        </div>

                        <div className="flex gap-4 text-xs text-slate-500">
                            <span className="flex items-center gap-2">
                                <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
                                Received
                            </span>
                            <span className="flex items-center gap-2">
                                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                                Resolved
                            </span>
                        </div>
                    </div>

                    <div className="mt-8 flex h-64 items-end justify-between gap-3 border-b border-slate-100 px-2">
                        {weeklyData.map((item) => (
                            <div key={item.day} className="flex h-full flex-1 items-end justify-center gap-1">
                                <div
                                    title={`${item.conversations} conversations received`}
                                    className="w-full max-w-7 rounded-t-md bg-indigo-500 transition hover:bg-indigo-600"
                                    style={{ height: `${item.conversations}%` }}
                                />
                                <div
                                    title={`${item.resolved} conversations resolved`}
                                    className="w-full max-w-7 rounded-t-md bg-emerald-500 transition hover:bg-emerald-600"
                                    style={{ height: `${item.resolved}%` }}
                                />
                            </div>
                        ))}
                    </div>

                    <div className="mt-3 flex justify-between text-xs text-slate-400">
                        {weeklyData.map((item) => <span key={item.day}>{item.day}</span>)}
                    </div>
                </section>

                {/* Resolution Summary */}
                <section className="rounded-xl border border-slate-200 bg-white p-5">
                    <h2 className="font-semibold text-slate-900">Resolution Summary</h2>
                    <p className="mt-1 text-xs text-slate-500">Conversation status distribution</p>

                    <div className="my-8 flex justify-center">
                        <div
                            className="flex h-44 w-44 items-center justify-center rounded-full"
                            style={{
                                background: 'conic-gradient(#6366f1 0% 65%, #10b981 65% 90%, #f59e0b 90% 100%)',
                            }}
                        >
                            <div className="flex h-32 w-32 flex-col items-center justify-center rounded-full bg-white">
                                <span className="text-3xl font-bold text-slate-900">1,248</span>
                                <span className="text-xs text-slate-400">Total</span>
                            </div>
                        </div>
                    </div>

                    <div className="space-y-4">
                        {[
                            { name: 'Open', value: '65%', color: 'bg-indigo-500' },
                            { name: 'Resolved', value: '25%', color: 'bg-emerald-500' },
                            { name: 'Pending', value: '10%', color: 'bg-amber-500' },
                        ].map((item) => (
                            <div key={item.name} className="flex items-center justify-between">
                                <span className="flex items-center gap-2 text-sm text-slate-600">
                                    <span className={`h-2.5 w-2.5 rounded-full ${item.color}`} />
                                    {item.name}
                                </span>
                                <span className="text-sm font-semibold text-slate-800">{item.value}</span>
                            </div>
                        ))}
                    </div>
                </section>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="font-semibold text-slate-900">Performance Overview</h2>
                <p className="mt-1 text-xs text-slate-500">Key support metrics for this reporting period</p>

                <div className="mt-6 grid gap-6 sm:grid-cols-3">
                    {[
                        { name: 'First Response Time', value: '2m 34s', description: 'Average time to first reply' },
                        { name: 'Resolution Time', value: '18m 42s', description: 'Average time to resolve' },
                        { name: 'Messages per Conversation', value: '6.8', description: 'Average messages exchanged' },
                    ].map((item) => (
                        <div key={item.name}>
                            <p className="text-sm text-slate-500">{item.name}</p>
                            <p className="mt-2 text-2xl font-bold text-slate-900">{item.value}</p>
                            <p className="mt-1 text-xs text-slate-400">{item.description}</p>
                        </div>
                    ))}
                </div>
            </div>

            <p className="text-center text-xs text-slate-400">
                Demo analytics data · Actual reports will be connected to your backend.
            </p>
        </div>
    );
};

export default AnalyticsPage;
