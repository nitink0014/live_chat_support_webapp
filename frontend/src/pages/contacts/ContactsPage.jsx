
import { useState } from 'react';
import { Search, Plus, MoreHorizontal, Mail, Phone } from 'lucide-react';

const initialContacts = [
    { id: 1, name: 'Rahul Sharma', email: 'rahul@example.com', phone: '+91 98765 43210', conversations: 5, initials: 'RS' },
    { id: 2, name: 'Priya Verma', email: 'priya@example.com', phone: '+91 98765 12345', conversations: 3, initials: 'PV' },
    { id: 3, name: 'Aman Gupta', email: 'aman@example.com', phone: '+91 91234 56789', conversations: 8, initials: 'AG' },
    { id: 4, name: 'Sneha Singh', email: 'sneha@example.com', phone: '+91 99887 66554', conversations: 2, initials: 'SS' },
];

const ContactsPage = () => {
    const [search, setSearch] = useState('');

    const filteredContacts = initialContacts.filter((contact) =>
        `${contact.name} ${contact.email}`.toLowerCase().includes(search.toLowerCase())
    );

    return (
        <div className="mx-auto max-w-7xl space-y-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Contacts</h1>
                    <p className="mt-1 text-sm text-slate-500">Manage your customer relationships.</p>
                </div>
                <button className="flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
                    <Plus size={17} /> Add Contact
                </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white">
                <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
                    <div>
                        <h2 className="font-semibold text-slate-900">All Contacts</h2>
                        <p className="mt-1 text-xs text-slate-500">{filteredContacts.length} contacts</p>
                    </div>
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                        <Search size={16} className="text-slate-400" />
                        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search contacts..." className="w-full text-sm outline-none sm:w-56" />
                    </div>
                </div>

                <div className="divide-y divide-slate-100">
                    {filteredContacts.map((contact) => (
                        <div key={contact.id} className="flex flex-col justify-between gap-3 p-5 transition hover:bg-slate-50 sm:flex-row sm:items-center">
                            <div className="flex items-center gap-3">
                                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">{contact.initials}</div>
                                <div>
                                    <p className="text-sm font-semibold text-slate-800">{contact.name}</p>
                                    <p className="mt-1 text-xs text-slate-400">{contact.conversations} conversations</p>
                                </div>
                            </div>

                            <div className="flex flex-wrap gap-4 text-xs text-slate-500">
                                <span className="flex items-center gap-2"><Mail size={14} />{contact.email}</span>
                                <span className="flex items-center gap-2"><Phone size={14} />{contact.phone}</span>
                            </div>

                            <button className="self-end rounded-lg p-2 text-slate-400 hover:bg-slate-100 sm:self-auto"><MoreHorizontal size={18} /></button>
                        </div>
                    ))}
                    {filteredContacts.length === 0 && <p className="p-8 text-center text-sm text-slate-500">No contacts found.</p>}
                </div>
            </div>
        </div>
    );
};

export default ContactsPage;
