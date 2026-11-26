
import { useState } from 'react';
import { Search, Plus, MoreHorizontal, Clock, CheckCircle2, CircleDot } from 'lucide-react';

const initialTickets = [
    { id: 'TKT-1001', subject: 'Order delivery delay', customer: 'Rahul Sharma', priority: 'High', status: 'Open', date: 'Nov 25, 2026' },
    { id: 'TKT-1002', subject: 'Payment confirmation issue', customer: 'Priya Verma', priority: 'Medium', status: 'In Progress', date: 'Nov 24, 2026' },
    { id: 'TKT-1003', subject: 'Account login problem', customer: 'Aman Gupta', priority: 'Low', status: 'Resolved', date: 'Nov 23, 2026' },
    { id: 'TKT-1004', subject: 'Product information request', customer: 'Sneha Singh', priority: 'Medium', status: 'Open', date: 'Nov 22, 2026' },
];

const TicketsPage = () => {
    const [search, setSearch] = useState('');

    const filteredTickets = initialTickets.filter((ticket) =>
        `${ticket.id} ${ticket.subject} ${ticket.customer}`.toLowerCase().includes(search.toLowerCase())
    );

    return (
        <div className="mx-auto max-w-7xl space-y-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Tickets</h1>
                    <p className="mt-1 text-sm text-slate-500">Track and manage customer support requests.</p>
                </div>
                <button className="flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
                    <Plus size={17} /> Create Ticket
                </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
                {[
                    { title: 'Open Tickets', value: '24', icon: CircleDot, color: 'text-indigo-600 bg-indigo-50' },
                    { title: 'In Progress', value: '12', icon: Clock, color: 'text-amber-600 bg-amber-50' },
                    { title: 'Resolved', value: '186', icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50' },
                ].map((item) => {
                    const Icon = item.icon;
                    return (
                        <div key={item.title} className="rounded-xl border border-slate-200 bg-white p-5">
                            <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${item.color}`}><Icon size={20} /></div>
                            <p className="mt-4 text-sm text-slate-500">{item.title}</p>
                            <p className="mt-1 text-2xl font-bold text-slate-900">{item.value}</p>
                        </div>
                    );
                })}
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
                    <div>
                        <h2 className="font-semibold text-slate-900">All Tickets</h2>
                        <p className="mt-1 text-xs text-slate-500">Customer support requests</p>
                    </div>
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                        <Search size={16} className="text-slate-400" />
                        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tickets..." className="w-full text-sm outline-none sm:w-56" />
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left">
                        <thead className="bg-slate-50 text-xs text-slate-500">
                            <tr>
                                <th className="px-5 py-3 font-medium">Ticket ID</th>
                                <th className="px-5 py-3 font-medium">Subject</th>
                                <th className="px-5 py-3 font-medium">Customer</th>
                                <th className="px-5 py-3 font-medium">Priority</th>
                                <th className="px-5 py-3 font-medium">Status</th>
                                <th className="px-5 py-3 font-medium">Created</th>
                                <th className="px-5 py-3"></th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {filteredTickets.map((ticket) => (
                                <tr key={ticket.id} className="hover:bg-slate-50">
                                    <td className="px-5 py-4 text-xs font-semibold text-indigo-600">{ticket.id}</td>
                                    <td className="px-5 py-4 text-sm font-medium text-slate-800">{ticket.subject}</td>
                                    <td className="px-5 py-4 text-sm text-slate-600">{ticket.customer}</td>
                                    <td className="px-5 py-4">
                                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${ticket.priority === 'High' ? 'bg-rose-50 text-rose-600' : ticket.priority === 'Medium' ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-600'}`}>{ticket.priority}</span>
                                    </td>
                                    <td className="px-5 py-4 text-xs text-slate-600">{ticket.status}</td>
                                    <td className="px-5 py-4 text-xs text-slate-500">{ticket.date}</td>
                                    <td className="px-5 py-4"><button className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><MoreHorizontal size={18} /></button></td>
                                </tr>
                            ))}
                            {filteredTickets.length === 0 && <tr><td colSpan="7" className="p-8 text-center text-sm text-slate-500">No tickets found.</td></tr>}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

export default TicketsPage;
