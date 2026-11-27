
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
    Search,
    Mail,
    Circle,
    ShieldCheck,
    Headset,
    RefreshCw,
    X,
    Check,
    Building2,
    Globe,
    Settings2,
    Copy,
    Eye,
    EyeOff,
    UserPlus,
    KeyRound,
    Power,
} from 'lucide-react';

import { useProperty } from '../../context/PropertyContext';
import api from '../../services/api';

// ==========================================
// HELPERS
// ==========================================

const getInitials = (name) => {
    if (!name) return 'U';

    return name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join('');
};

const formatDate = (date) => {
    if (!date) return 'Unknown';

    const formattedDate = new Date(date);

    if (Number.isNaN(formattedDate.getTime())) return 'Unknown';

    return formattedDate.toLocaleDateString();
};

// ==========================================
// AGENTS PAGE
// ==========================================

const AgentsPage = () => {
    const {
        selectedPropertyId,
        properties,
        propertiesLoading,
        permissions,
    } = useProperty();

    const [agents, setAgents] = useState([]);
    const [search, setSearch] = useState('');

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    const [error, setError] = useState('');
    const [successMessage, setSuccessMessage] = useState('');

    const canManageAgents = permissions?.manageAgents === true;

    // Agent status update
    const [updatingMembershipId, setUpdatingMembershipId] = useState(null);

    // Create agent modal
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [creatingAgent, setCreatingAgent] = useState(false);
    const [createError, setCreateError] = useState('');

    const [agentForm, setAgentForm] = useState({
        name: '',
        email: '',
        password: '',
    });

    const [showPassword, setShowPassword] = useState(false);

    // Credentials display
    const [createdCredentials, setCreatedCredentials] = useState(null);
    const [copiedCredentials, setCopiedCredentials] = useState(false);

    // Property assignment modal
    const [showAssignmentModal, setShowAssignmentModal] = useState(false);
    const [selectedAgent, setSelectedAgent] = useState(null);
    const [selectedPropertyIds, setSelectedPropertyIds] = useState([]);
    const [assigningProperties, setAssigningProperties] = useState(false);
    const [loadingAgentProperties, setLoadingAgentProperties] = useState(false);
    const [assignmentError, setAssignmentError] = useState('');

    // ==========================================
    // ACTIVE PROPERTIES
    // ==========================================

    const activeProperties = useMemo(() => {
        return (properties || []).filter(
            (property) => property.propertyStatus === 'active'
        );
    }, [properties]);

    // ==========================================
    // FETCH MEMBERS
    // ==========================================

    const fetchAgents = useCallback(async (isRefresh = false) => {
        if (!selectedPropertyId) {
            setAgents([]);
            setLoading(false);
            setRefreshing(false);
            return;
        }

        try {
            if (isRefresh) {
                setRefreshing(true);
            } else {
                setLoading(true);
            }

            setError('');

            const response = await api.get('/agents', {
                headers: {
                    'x-property-id': selectedPropertyId,
                },
            });

            setAgents(response.data?.agents || []);
        } catch (err) {
            console.error('Fetch agents error:', err);

            setError(
                err.response?.data?.message ||
                'Unable to load team members.'
            );

            setAgents([]);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [selectedPropertyId]);

    useEffect(() => {
        if (propertiesLoading) return;

        if (!selectedPropertyId) {
            setAgents([]);
            setLoading(false);
            setError('Please select a property first.');
            return;
        }

        fetchAgents();
    }, [
        propertiesLoading,
        selectedPropertyId,
        fetchAgents,
    ]);

    // ==========================================
    // ACTIVATE / DEACTIVATE AGENT
    // ==========================================

    const handleToggleAgentStatus = async (agent) => {
        if (!canManageAgents) return;

        if (!selectedPropertyId) {
            setError('Please select a property first.');
            return;
        }

        if (!agent.membershipId) {
            setError('Membership ID is missing. Unable to update agent status.');
            return;
        }

        // Only agents can be activated or deactivated here.
        if (agent.role !== 'agent') return;

        // Prevent simultaneous status updates.
        if (updatingMembershipId) return;

        const isCurrentlyActive =
            agent.membershipStatus === 'active';

        const newStatus = isCurrentlyActive
            ? 'inactive'
            : 'active';

        const action = isCurrentlyActive
            ? 'deactivate'
            : 'activate';

        const confirmed = window.confirm(
            `Are you sure you want to ${action} ${agent.name}?`
        );

        if (!confirmed) return;

        try {
            setUpdatingMembershipId(agent.membershipId);
            setError('');
            setSuccessMessage('');

            const response = await api.patch(
                `/agents/${agent.membershipId}/status`,
                {
                    status: newStatus,
                },
                {
                    headers: {
                        'x-property-id': selectedPropertyId,
                    },
                }
            );

            setSuccessMessage(
                response.data?.message ||
                `Agent ${action}d successfully.`
            );

            // Refresh members after successful update.
            await fetchAgents(true);
        } catch (err) {
            console.error('Update agent status error:', err);

            setError(
                err.response?.data?.message ||
                `Unable to ${action} agent.`
            );
        } finally {
            setUpdatingMembershipId(null);
        }
    };

    // ==========================================
    // CREATE AGENT
    // ==========================================

    const handleCreateAgent = async (e) => {
        e.preventDefault();

        if (!canManageAgents) {
            setCreateError(
                'You do not have permission to create agents.'
            );
            return;
        }

        if (!selectedPropertyId) {
            setCreateError('Please select a property first.');
            return;
        }

        const payload = {
            name: agentForm.name.trim(),
            email: agentForm.email.trim().toLowerCase(),
            password: agentForm.password,
        };

        if (!payload.name || !payload.email || !payload.password) {
            setCreateError('All fields are required.');
            return;
        }

        if (payload.password.length < 8) {
            setCreateError(
                'Password must contain at least 8 characters.'
            );
            return;
        }

        try {
            setCreatingAgent(true);
            setCreateError('');
            setSuccessMessage('');

            const response = await api.post(
                '/agents/create',
                payload,
                {
                    headers: {
                        'x-property-id': selectedPropertyId,
                    },
                }
            );

            setCreatedCredentials({
                name: payload.name,
                email: payload.email,
                password: payload.password,
            });

            setAgentForm({
                name: '',
                email: '',
                password: '',
            });

            setShowCreateModal(false);
            setShowPassword(false);

            setSuccessMessage(
                response.data?.message ||
                'Agent created successfully.'
            );

            await fetchAgents(true);
        } catch (err) {
            console.error('Create agent error:', err);

            setCreateError(
                err.response?.data?.message ||
                'Unable to create agent account.'
            );
        } finally {
            setCreatingAgent(false);
        }
    };

    const closeCreateModal = () => {
        if (creatingAgent) return;

        setShowCreateModal(false);
        setCreateError('');
        setShowPassword(false);

        setAgentForm({
            name: '',
            email: '',
            password: '',
        });
    };

    // ==========================================
    // COPY CREDENTIALS
    // ==========================================

    const handleCopyCredentials = async () => {
        if (!createdCredentials) return;

        const text = [
            'Chat Support Agent Login',
            `Name: ${createdCredentials.name}`,
            `Email: ${createdCredentials.email}`,
            `Temporary Password: ${createdCredentials.password}`,
            'Please change your password after your first login.',
        ].join('\n');

        try {
            await navigator.clipboard.writeText(text);
            setCopiedCredentials(true);

            setTimeout(() => setCopiedCredentials(false), 2000);
        } catch (err) {
            console.error('Copy credentials error:', err);
        }
    };

    // ==========================================
    // PROPERTY ASSIGNMENT
    // ==========================================

    const openAssignmentModal = async (agent) => {
        setSelectedAgent(agent);
        setSelectedPropertyIds([]);
        setAssignmentError('');
        setLoadingAgentProperties(true);
        setShowAssignmentModal(true);

        try {
            const response = await api.get(
                `/agents/${agent.userId}/properties`,
                {
                    headers: {
                        'x-property-id': selectedPropertyId,
                    },
                }
            );

            setSelectedPropertyIds(
                (response.data?.assignedPropertyIds || []).map(String)
            );
        } catch (err) {
            console.error('Fetch agent properties error:', err);

            setAssignmentError(
                err.response?.data?.message ||
                'Unable to load agent property assignments.'
            );
        } finally {
            setLoadingAgentProperties(false);
        }
    };

    const closeAssignmentModal = () => {
        if (assigningProperties || loadingAgentProperties) return;

        setShowAssignmentModal(false);
        setSelectedAgent(null);
        setSelectedPropertyIds([]);
        setAssignmentError('');
    };

    const handlePropertySelection = (propertyId) => {
        const id = String(propertyId);

        setSelectedPropertyIds((previous) => {
            if (previous.includes(id)) {
                return previous.filter((item) => item !== id);
            }

            return [...previous, id];
        });
    };

    const handleAssignProperties = async (e) => {
        e.preventDefault();

        if (!canManageAgents || !selectedAgent) return;
        if (loadingAgentProperties || assignmentError) return;

        try {
            setAssigningProperties(true);
            setAssignmentError('');
            setSuccessMessage('');

            const response = await api.post(
                `/agents/${selectedAgent.userId}/properties`,
                {
                    propertyIds: selectedPropertyIds,
                },
                {
                    headers: {
                        'x-property-id': selectedPropertyId,
                    },
                }
            );

            const assignedCount =
                response.data?.assigned?.length || 0;

            const existingCount =
                response.data?.alreadyAssigned?.length || 0;

            const deactivatedCount =
                response.data?.deactivated?.length || 0;

            setSuccessMessage(
                `Assignments updated. ${assignedCount} assigned/reactivated, ${existingCount} unchanged, ${deactivatedCount} access removed.`
            );

            setShowAssignmentModal(false);
            setSelectedAgent(null);
            setSelectedPropertyIds([]);

            await fetchAgents(true);
        } catch (err) {
            console.error('Update agent assignments error:', err);

            setAssignmentError(
                err.response?.data?.message ||
                'Unable to update property assignments.'
            );
        } finally {
            setAssigningProperties(false);
        }
    };

    // ==========================================
    // SEARCH AND STATISTICS
    // ==========================================

    const filteredAgents = useMemo(() => {
        return agents.filter((agent) =>
            [
                agent.name,
                agent.email,
                agent.role,
                agent.membershipStatus,
                agent.accountStatus,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(search.toLowerCase())
        );
    }, [agents, search]);

    const activeMembers = agents.filter(
        (agent) => agent.membershipStatus === 'active'
    ).length;

    const administrators = agents.filter(
        (agent) => agent.role === 'admin'
    ).length;

    const activeAgents = agents.filter(
        (agent) =>
            agent.role === 'agent' &&
            agent.membershipStatus === 'active'
    ).length;

    const getStatusStyle = (status) => {
        switch (status) {
            case 'active':
                return 'text-emerald-600';

            case 'suspended':
            case 'inactive':
                return 'text-red-600';

            default:
                return 'text-amber-600';
        }
    };

    // ==========================================
    // LOADING STATE
    // ==========================================

    if (propertiesLoading || loading) {
        return (
            <div className="flex min-h-[300px] items-center justify-center">
                <div className="text-center">
                    <RefreshCw
                        size={25}
                        className="mx-auto animate-spin text-indigo-600"
                    />

                    <p className="mt-3 text-sm text-slate-500">
                        Loading team members...
                    </p>
                </div>
            </div>
        );
    }

    // ==========================================
    // MAIN UI
    // ==========================================

    return (
        <div className="mx-auto max-w-7xl space-y-6">

            {/* PAGE HEADING */}

            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">
                        Team Members
                    </h1>

                    <p className="mt-1 text-sm text-slate-500">
                        Create agents and manage their property access.
                    </p>
                </div>

                {canManageAgents && (
                    <button
                        type="button"
                        onClick={() => {
                            setCreateError('');
                            setShowCreateModal(true);
                        }}
                        className="flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                    >
                        <UserPlus size={17} />
                        Create Agent
                    </button>
                )}
            </div>

            {/* SUCCESS MESSAGE */}

            {successMessage && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                    <p className="text-sm text-emerald-700">
                        {successMessage}
                    </p>
                </div>
            )}

            {/* ERROR */}

            {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                    <p className="text-sm text-red-700">
                        {error}
                    </p>

                    <button
                        type="button"
                        onClick={() => fetchAgents()}
                        className="mt-2 text-sm font-semibold text-red-700 underline"
                    >
                        Try again
                    </button>
                </div>
            )}

            {/* STATISTICS */}

            <div className="grid gap-4 sm:grid-cols-3">

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                        <Headset size={20} />
                    </div>

                    <p className="mt-4 text-sm text-slate-500">
                        Total Members
                    </p>

                    <p className="mt-1 text-2xl font-bold text-slate-900">
                        {agents.length}
                    </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-50 text-purple-600">
                        <ShieldCheck size={20} />
                    </div>

                    <p className="mt-4 text-sm text-slate-500">
                        Administrators
                    </p>

                    <p className="mt-1 text-2xl font-bold text-slate-900">
                        {administrators}
                    </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                        <Circle size={20} fill="currentColor" />
                    </div>

                    <p className="mt-4 text-sm text-slate-500">
                        Active Members
                    </p>

                    <p className="mt-1 text-2xl font-bold text-slate-900">
                        {activeMembers}
                    </p>

                    <p className="mt-1 text-xs text-slate-400">
                        {activeAgents} active agents
                    </p>
                </div>

            </div>

            {/* MEMBERS TABLE */}

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">

                <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
                    <div>
                        <h2 className="font-semibold text-slate-900">
                            All Members
                        </h2>

                        <p className="mt-1 text-xs text-slate-500">
                            Real team members for the selected property
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">

                        <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                            <Search size={16} className="text-slate-400" />

                            <input
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search members..."
                                className="w-full text-sm outline-none sm:w-48"
                            />
                        </div>

                        <button
                            type="button"
                            onClick={() => fetchAgents(true)}
                            disabled={refreshing || Boolean(updatingMembershipId)}
                            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                            title="Refresh members"
                        >
                            <RefreshCw
                                size={17}
                                className={refreshing ? 'animate-spin' : ''}
                            />
                        </button>

                    </div>
                </div>

                <div className="overflow-x-auto">

                    <table className="w-full min-w-[1050px] text-left">

                        <thead className="bg-slate-50 text-xs text-slate-500">
                            <tr>
                                <th className="px-5 py-3 font-medium">Member</th>
                                <th className="px-5 py-3 font-medium">Role</th>
                                <th className="px-5 py-3 font-medium">Status</th>
                                <th className="px-5 py-3 font-medium">Access</th>
                                <th className="px-5 py-3 font-medium">Joined</th>
                                <th className="px-5 py-3 font-medium">Actions</th>
                            </tr>
                        </thead>

                        <tbody className="divide-y divide-slate-100">

                            {error ? (
                                <tr>
                                    <td colSpan="6" className="p-10 text-center text-sm text-slate-500">
                                        Unable to display team members.
                                    </td>
                                </tr>
                            ) : filteredAgents.length === 0 ? (
                                <tr>
                                    <td colSpan="6" className="p-10 text-center text-sm text-slate-500">
                                        No team members found.
                                    </td>
                                </tr>
                            ) : (
                                filteredAgents.map((agent) => {
                                    const isUpdating =
                                        updatingMembershipId === agent.membershipId;

                                    const isActive =
                                        agent.membershipStatus === 'active';

                                    return (
                                        <tr
                                            key={agent.membershipId}
                                            className="hover:bg-slate-50"
                                        >

                                            {/* MEMBER */}

                                            <td className="px-5 py-4">
                                                <div className="flex items-center gap-3">

                                                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
                                                        {getInitials(agent.name)}
                                                    </div>

                                                    <div>
                                                        <p className="text-sm font-semibold text-slate-800">
                                                            {agent.name}
                                                        </p>

                                                        <p className="mt-1 flex items-center gap-1 text-xs text-slate-400">
                                                            <Mail size={12} />
                                                            {agent.email}
                                                        </p>
                                                    </div>

                                                </div>
                                            </td>

                                            {/* ROLE */}

                                            <td className="px-5 py-4">
                                                <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium capitalize text-indigo-700">
                                                    {agent.role}
                                                </span>
                                            </td>

                                            {/* STATUS */}

                                            <td className="px-5 py-4">
                                                <span
                                                    className={`inline-flex items-center gap-1.5 text-xs font-medium capitalize ${getStatusStyle(agent.membershipStatus)}`}
                                                >
                                                    <Circle size={7} fill="currentColor" />
                                                    {agent.membershipStatus}
                                                </span>
                                            </td>

                                            {/* ACCESS */}

                                            <td className="px-5 py-4 text-sm text-slate-500">
                                                Property member
                                            </td>

                                            {/* JOINED */}

                                            <td className="px-5 py-4 text-xs text-slate-500">
                                                {formatDate(agent.joinedAt)}
                                            </td>

                                            {/* ACTIONS */}

                                            <td className="px-5 py-4">

                                                {canManageAgents && agent.role === 'agent' ? (
                                                    <div className="flex items-center gap-2">

                                                        {/* ASSIGN PROPERTIES */}

                                                        <button
                                                            type="button"
                                                            onClick={() => openAssignmentModal(agent)}
                                                            disabled={Boolean(updatingMembershipId)}
                                                            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-indigo-200 px-3 py-2 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
                                                        >
                                                            <Settings2 size={14} />
                                                            Assign Properties
                                                        </button>

                                                        {/* ACTIVATE / DEACTIVATE */}

                                                        <button
                                                            type="button"
                                                            onClick={() => handleToggleAgentStatus(agent)}
                                                            disabled={Boolean(updatingMembershipId)}
                                                            className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                                                isActive
                                                                    ? 'border-red-200 text-red-600 hover:bg-red-50'
                                                                    : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50'
                                                            }`}
                                                        >
                                                            {isUpdating ? (
                                                                <RefreshCw
                                                                    size={14}
                                                                    className="animate-spin"
                                                                />
                                                            ) : (
                                                                <Power size={14} />
                                                            )}

                                                            {isUpdating
                                                                ? 'Updating...'
                                                                : isActive
                                                                    ? 'Deactivate'
                                                                    : 'Activate'}
                                                        </button>

                                                    </div>
                                                ) : agent.role === 'admin' ? (
                                                    <span className="text-xs text-slate-400">
                                                        Administrator
                                                    </span>
                                                ) : null}

                                            </td>

                                        </tr>
                                    );
                                })
                            )}

                        </tbody>

                    </table>

                </div>

            </div>

            {/* CREATE AGENT MODAL */}

            {canManageAgents && showCreateModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">

                    <div className="my-8 w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl">

                        <div className="flex items-center justify-between border-b border-slate-100 p-5">

                            <div>
                                <h2 className="text-lg font-bold text-slate-900">
                                    Create Agent Account
                                </h2>

                                <p className="mt-1 text-xs text-slate-500">
                                    Create login credentials for a new agent.
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={closeCreateModal}
                                disabled={creatingAgent}
                                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
                            >
                                <X size={19} />
                            </button>

                        </div>

                        <form onSubmit={handleCreateAgent} className="space-y-5 p-5">

                            {/* NAME */}

                            <div>
                                <label className="mb-2 block text-sm font-medium text-slate-700">
                                    Agent Name
                                </label>

                                <input
                                    type="text"
                                    required
                                    minLength={2}
                                    maxLength={80}
                                    value={agentForm.name}
                                    onChange={(e) =>
                                        setAgentForm((prev) => ({
                                            ...prev,
                                            name: e.target.value,
                                        }))
                                    }
                                    placeholder="Enter agent name"
                                    className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                                />
                            </div>

                            {/* EMAIL */}

                            <div>
                                <label className="mb-2 block text-sm font-medium text-slate-700">
                                    Email Address
                                </label>

                                <input
                                    type="email"
                                    required
                                    value={agentForm.email}
                                    onChange={(e) =>
                                        setAgentForm((prev) => ({
                                            ...prev,
                                            email: e.target.value,
                                        }))
                                    }
                                    placeholder="agent@example.com"
                                    className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                                />
                            </div>

                            {/* PASSWORD */}

                            <div>
                                <label className="mb-2 block text-sm font-medium text-slate-700">
                                    Temporary Password
                                </label>

                                <div className="relative">
                                    <KeyRound
                                        size={17}
                                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                                    />

                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        required
                                        minLength={8}
                                        maxLength={128}
                                        value={agentForm.password}
                                        onChange={(e) =>
                                            setAgentForm((prev) => ({
                                                ...prev,
                                                password: e.target.value,
                                            }))
                                        }
                                        placeholder="At least 8 characters"
                                        className="w-full rounded-lg border border-slate-200 px-3 py-2.5 pl-10 pr-11 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                                    />

                                    <button
                                        type="button"
                                        onClick={() => setShowPassword((prev) => !prev)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                                    >
                                        {showPassword ? (
                                            <EyeOff size={17} />
                                        ) : (
                                            <Eye size={17} />
                                        )}
                                    </button>
                                </div>

                                <p className="mt-2 text-xs text-slate-400">
                                    The agent will be required to change this password after logging in.
                                </p>
                            </div>

                            {/* ERROR */}

                            {createError && (
                                <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                                    {createError}
                                </div>
                            )}

                            {/* ACTIONS */}

                            <div className="flex justify-end gap-3 pt-2">

                                <button
                                    type="button"
                                    onClick={closeCreateModal}
                                    disabled={creatingAgent}
                                    className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    disabled={creatingAgent}
                                    className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                                >
                                    {creatingAgent ? (
                                        <RefreshCw size={16} className="animate-spin" />
                                    ) : (
                                        <UserPlus size={16} />
                                    )}

                                    {creatingAgent ? 'Creating...' : 'Create Agent'}
                                </button>

                            </div>

                        </form>

                    </div>

                </div>
            )}

            {/* NEW AGENT CREDENTIALS */}

            {createdCredentials && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">

                    <div className="flex items-center gap-2">
                        <ShieldCheck size={19} className="text-amber-700" />

                        <h3 className="text-sm font-semibold text-amber-900">
                            Agent Account Created
                        </h3>
                    </div>

                    <p className="mt-2 text-xs leading-5 text-amber-800">
                        Share these credentials securely with the agent. The temporary password is displayed only in this session. Ask the agent to change it after their first login.
                    </p>

                    <div className="mt-4 space-y-2 rounded-lg border border-amber-200 bg-white p-4 text-sm">

                        <p>
                            <span className="font-semibold text-slate-600">Name:</span>{' '}
                            {createdCredentials.name}
                        </p>

                        <p>
                            <span className="font-semibold text-slate-600">Email:</span>{' '}
                            {createdCredentials.email}
                        </p>

                        <p className="break-all">
                            <span className="font-semibold text-slate-600">
                                Temporary password:
                            </span>{' '}
                            {createdCredentials.password}
                        </p>

                    </div>

                    <div className="mt-4 flex flex-wrap gap-3">

                        <button
                            type="button"
                            onClick={handleCopyCredentials}
                            className="flex items-center gap-2 rounded-lg bg-amber-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-amber-800"
                        >
                            {copiedCredentials ? (
                                <Check size={15} />
                            ) : (
                                <Copy size={15} />
                            )}

                            {copiedCredentials ? 'Copied' : 'Copy Credentials'}
                        </button>

                        <button
                            type="button"
                            onClick={() => setCreatedCredentials(null)}
                            className="rounded-lg border border-amber-300 px-4 py-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                        >
                            Close
                        </button>

                    </div>

                </div>
            )}

            {/* PROPERTY ASSIGNMENT MODAL */}

            {canManageAgents && showAssignmentModal && selectedAgent && (
                <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">

                    <div className="my-8 w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-xl">

                        <div className="flex items-center justify-between border-b border-slate-100 p-5">

                            <div>
                                <h2 className="text-lg font-bold text-slate-900">
                                    Assign Properties
                                </h2>

                                <p className="mt-1 text-xs text-slate-500">
                                    Choose websites for this agent.
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={closeAssignmentModal}
                                disabled={assigningProperties || loadingAgentProperties}
                                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
                            >
                                <X size={19} />
                            </button>

                        </div>

                        <form onSubmit={handleAssignProperties}>

                            <div className="space-y-5 p-5">

                                {/* SELECTED AGENT */}

                                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">

                                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
                                        {getInitials(selectedAgent.name)}
                                    </div>

                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold text-slate-800">
                                            {selectedAgent.name}
                                        </p>

                                        <p className="truncate text-xs text-slate-500">
                                            {selectedAgent.email}
                                        </p>
                                    </div>

                                    <span className="ml-auto rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-medium text-indigo-700">
                                        Agent
                                    </span>

                                </div>

                                {/* PROPERTY LIST */}

                                <div>

                                    <div className="mb-3 flex items-center justify-between">

                                        <div>
                                            <h3 className="text-sm font-semibold text-slate-800">
                                                Available Websites
                                            </h3>

                                            <p className="mt-1 text-xs text-slate-500">
                                                Select or deselect properties for this agent.
                                            </p>
                                        </div>

                                        <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                                            {selectedPropertyIds.length} selected
                                        </span>

                                    </div>

                                    {loadingAgentProperties ? (
                                        <div className="rounded-xl border border-slate-200 p-8 text-center">

                                            <RefreshCw
                                                size={24}
                                                className="mx-auto animate-spin text-indigo-600"
                                            />

                                            <p className="mt-3 text-sm text-slate-500">
                                                Loading existing assignments...
                                            </p>

                                        </div>
                                    ) : activeProperties.length === 0 ? (
                                        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">

                                            <Building2
                                                size={28}
                                                className="mx-auto text-slate-300"
                                            />

                                            <p className="mt-3 text-sm font-medium text-slate-600">
                                                No active properties found
                                            </p>

                                        </div>
                                    ) : (
                                        <div className="max-h-64 space-y-2 overflow-y-auto pr-1">

                                            {activeProperties.map((property) => {
                                                const propertyId = String(property.propertyId);

                                                const isSelected =
                                                    selectedPropertyIds.includes(propertyId);

                                                return (
                                                    <label
                                                        key={propertyId}
                                                        className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition ${
                                                            isSelected
                                                                ? 'border-indigo-300 bg-indigo-50'
                                                                : 'border-slate-200 hover:bg-slate-50'
                                                        }`}
                                                    >

                                                        <input
                                                            type="checkbox"
                                                            checked={isSelected}
                                                            disabled={
                                                                assigningProperties ||
                                                                loadingAgentProperties
                                                            }
                                                            onChange={() =>
                                                                handlePropertySelection(propertyId)
                                                            }
                                                            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                                                        />

                                                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-indigo-600">
                                                            <Globe size={19} />
                                                        </div>

                                                        <div className="min-w-0 flex-1">
                                                            <p className="truncate text-sm font-semibold text-slate-800">
                                                                {property.propertyName}
                                                            </p>

                                                            <p className="mt-1 truncate text-xs text-slate-500">
                                                                {property.websiteUrl || 'Website URL not available'}
                                                            </p>
                                                        </div>

                                                        {isSelected && (
                                                            <Check
                                                                size={18}
                                                                className="shrink-0 text-indigo-600"
                                                            />
                                                        )}

                                                    </label>
                                                );
                                            })}

                                        </div>
                                    )}

                                </div>

                                {/* INFORMATION */}

                                <div className="rounded-lg border border-blue-100 bg-blue-50 p-3">
                                    <p className="text-xs leading-5 text-blue-800">
                                        Checked websites will be accessible to this agent. Unchecked websites will have their access removed. Changes only affect properties you are authorized to manage.
                                    </p>
                                </div>

                                {/* ERROR */}

                                {assignmentError && (
                                    <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                                        <p className="text-sm text-red-700">
                                            {assignmentError}
                                        </p>
                                    </div>
                                )}

                            </div>

                            {/* MODAL FOOTER */}

                            <div className="flex justify-end gap-3 border-t border-slate-100 bg-slate-50 p-5">

                                <button
                                    type="button"
                                    onClick={closeAssignmentModal}
                                    disabled={
                                        assigningProperties ||
                                        loadingAgentProperties
                                    }
                                    className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600"
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    disabled={
                                        assigningProperties ||
                                        loadingAgentProperties ||
                                        Boolean(assignmentError)
                                    }
                                    className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                                >
                                    {assigningProperties ? (
                                        <RefreshCw
                                            size={16}
                                            className="animate-spin"
                                        />
                                    ) : (
                                        <Check size={16} />
                                    )}

                                    {assigningProperties
                                        ? 'Saving...'
                                        : 'Save Assignments'}
                                </button>

                            </div>

                        </form>

                    </div>

                </div>
            )}

        </div>
    );
};

export default AgentsPage;
