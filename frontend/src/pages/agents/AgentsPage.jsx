
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
    Search,
    Mail,
    Circle,
    ShieldCheck,
    Headset,
    RefreshCw,
    Users,
    X,
    Send,
    Clock,
    Trash2,
    Copy,
    Check,
    Building2,
    Globe,
    Settings2,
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

    // Team members
    const [agents, setAgents] = useState([]);
    const [invitations, setInvitations] = useState([]);

    // Search
    const [search, setSearch] = useState('');

    // Loading states
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [invitationsLoading, setInvitationsLoading] = useState(false);

    // Messages
    const [error, setError] = useState('');
    const [invitationError, setInvitationError] = useState('');
    const [successMessage, setSuccessMessage] = useState('');

    // Invitation modal
    const [showInviteModal, setShowInviteModal] = useState(false);
    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteRole, setInviteRole] = useState('agent');
    const [sendingInvitation, setSendingInvitation] = useState(false);

    // Development token
    const [createdToken, setCreatedToken] = useState('');

    // Invitation actions
    const [revokingId, setRevokingId] = useState(null);
    const [copied, setCopied] = useState(false);

    // Property assignment modal
    const [showAssignmentModal, setShowAssignmentModal] = useState(false);
    const [selectedAgent, setSelectedAgent] = useState(null);
    const [selectedPropertyIds, setSelectedPropertyIds] = useState([]);
    const [assigningProperties, setAssigningProperties] = useState(false);
    const [loadingAgentProperties, setLoadingAgentProperties] = useState(false);
    const [assignmentError, setAssignmentError] = useState('');

    // Permission
    const canManageAgents = permissions?.manageAgents === true;

    // Active properties available to current admin
    const activeProperties = useMemo(() => {
        return (properties || []).filter(
            (property) => property.propertyStatus === 'active'
        );
    }, [properties]);


    // ==========================================
    // FETCH TEAM MEMBERS
    // ==========================================

    const fetchAgents = useCallback(async (isRefresh = false) => {
        try {
            if (isRefresh) {
                setRefreshing(true);
            } else {
                setLoading(true);
            }

            setError('');

            const response = await api.get('/agents');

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
    }, []);


    // ==========================================
    // FETCH PENDING INVITATIONS
    // ADMIN ONLY
    // ==========================================

    const fetchInvitations = useCallback(async () => {
        if (!canManageAgents) {
            setInvitations([]);
            return;
        }

        try {
            setInvitationsLoading(true);
            setInvitationError('');

            const response = await api.get('/agents/invitations');

            setInvitations(response.data?.invitations || []);
        } catch (err) {
            console.error('Fetch invitations error:', err);

            setInvitationError(
                err.response?.data?.message ||
                'Unable to load pending invitations.'
            );

            setInvitations([]);
        } finally {
            setInvitationsLoading(false);
        }
    }, [canManageAgents]);


    // ==========================================
    // INITIAL LOAD
    // ==========================================

    useEffect(() => {
        if (propertiesLoading) return;

        if (!selectedPropertyId) {
            setAgents([]);
            setInvitations([]);
            setLoading(false);
            setError('Please select a property first.');
            return;
        }

        fetchAgents();
        fetchInvitations();
    }, [
        propertiesLoading,
        selectedPropertyId,
        fetchAgents,
        fetchInvitations,
    ]);


    // ==========================================
    // OPEN PROPERTY ASSIGNMENT MODAL
    // FETCH EXISTING ASSIGNMENTS
    // ==========================================

    const openAssignmentModal = async (agent) => {
        setSelectedAgent(agent);
        setSelectedPropertyIds([]);
        setAssignmentError('');
        setLoadingAgentProperties(true);
        setShowAssignmentModal(true);

        try {
            const response = await api.get(
                `/agents/${agent.userId}/properties`
            );

            const assignedIds = (
                response.data?.assignedPropertyIds || []
            ).map(String);

            setSelectedPropertyIds(assignedIds);
        } catch (err) {
            console.error('Fetch agent properties error:', err);

            setAssignmentError(
                err.response?.data?.message ||
                'Unable to load this agent’s property assignments. Close the modal and try again.'
            );
        } finally {
            setLoadingAgentProperties(false);
        }
    };


    // ==========================================
    // CLOSE PROPERTY ASSIGNMENT MODAL
    // ==========================================

    const closeAssignmentModal = () => {
        if (assigningProperties || loadingAgentProperties) return;

        setShowAssignmentModal(false);
        setSelectedAgent(null);
        setSelectedPropertyIds([]);
        setAssignmentError('');
    };


    // ==========================================
    // SELECT / DESELECT PROPERTY
    // ==========================================

    const handlePropertySelection = (propertyId) => {
        const id = String(propertyId);

        setSelectedPropertyIds((previous) => {
            if (previous.includes(id)) {
                return previous.filter((item) => item !== id);
            }

            return [...previous, id];
        });
    };


    // ==========================================
    // SAVE / SYNCHRONIZE PROPERTY ASSIGNMENTS
    // ==========================================

    const handleAssignProperties = async (e) => {
        e.preventDefault();

        if (!canManageAgents || !selectedAgent) return;

        // Do not save if existing assignments failed to load.
        if (loadingAgentProperties || assignmentError) return;

        try {
            setAssigningProperties(true);
            setAssignmentError('');
            setSuccessMessage('');

            const response = await api.post(
                `/agents/${selectedAgent.userId}/properties`,
                {
                    // Empty array is allowed.
                    // It removes all assignments manageable by this admin.
                    propertyIds: selectedPropertyIds,
                }
            );

            const assignedCount = response.data?.assigned?.length || 0;
            const existingCount = response.data?.alreadyAssigned?.length || 0;
            const deactivatedCount = response.data?.deactivated?.length || 0;

            setSuccessMessage(
                `Assignments updated successfully. ${assignedCount} assigned/reactivated, ${existingCount} unchanged, ${deactivatedCount} access removed.`
            );

            setShowAssignmentModal(false);
            setSelectedAgent(null);
            setSelectedPropertyIds([]);

            // Refresh current property team list.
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
    // CREATE INVITATION
    // ADMIN ONLY
    // ==========================================

    const handleSendInvitation = async (e) => {
        e.preventDefault();

        if (!canManageAgents) {
            setInvitationError(
                'You do not have permission to invite members.'
            );
            return;
        }

        const normalizedEmail = inviteEmail.trim().toLowerCase();

        if (!normalizedEmail) {
            setInvitationError('Please enter an email address.');
            return;
        }

        try {
            setSendingInvitation(true);
            setInvitationError('');
            setSuccessMessage('');
            setCreatedToken('');

            const response = await api.post('/invitations', {
                email: normalizedEmail,
                role: inviteRole,
            });

            const invitation = response.data?.invitation;

            setSuccessMessage(
                response.data?.message ||
                'Invitation created successfully.'
            );

            if (invitation?.invitationToken) {
                setCreatedToken(invitation.invitationToken);
            }

            setInviteEmail('');
            setInviteRole('agent');

            await fetchInvitations();

            setShowInviteModal(false);
        } catch (err) {
            console.error('Create invitation error:', err);

            setInvitationError(
                err.response?.data?.message ||
                'Unable to create invitation.'
            );
        } finally {
            setSendingInvitation(false);
        }
    };


    // ==========================================
    // REVOKE INVITATION
    // ADMIN ONLY
    // ==========================================

    const handleRevokeInvitation = async (invitationId) => {
        if (!canManageAgents) return;

        const confirmed = window.confirm(
            'Are you sure you want to revoke this invitation?'
        );

        if (!confirmed) return;

        try {
            setRevokingId(invitationId);
            setInvitationError('');
            setSuccessMessage('');

            const response = await api.patch(
                `/agents/invitations/${invitationId}/revoke`
            );

            setSuccessMessage(
                response.data?.message ||
                'Invitation revoked successfully.'
            );

            await fetchInvitations();
        } catch (err) {
            console.error('Revoke invitation error:', err);

            setInvitationError(
                err.response?.data?.message ||
                'Unable to revoke invitation.'
            );
        } finally {
            setRevokingId(null);
        }
    };


    // ==========================================
    // COPY DEVELOPMENT TOKEN
    // ==========================================

    const handleCopyToken = async () => {
        try {
            await navigator.clipboard.writeText(createdToken);

            setCopied(true);

            setTimeout(() => setCopied(false), 2000);
        } catch (err) {
            console.error('Copy token error:', err);

            setInvitationError('Unable to copy invitation token.');
        }
    };


    // ==========================================
    // SEARCH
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


    // ==========================================
    // STATISTICS
    // ==========================================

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


    // ==========================================
    // STATUS STYLE
    // ==========================================

    const getStatusStyle = (status) => {
        switch (status) {
            case 'active':
                return 'text-emerald-600';

            case 'suspended':
                return 'text-red-600';

            default:
                return 'text-amber-600';
        }
    };


    // ==========================================
    // LOADING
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
    // UI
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
                        Manage agents and their property-level access.
                    </p>
                </div>

                {canManageAgents && (
                    <button
                        type="button"
                        onClick={() => {
                            setInvitationError('');
                            setShowInviteModal(true);
                        }}
                        className="flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                    >
                        <Users size={17} />
                        Invite Member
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


            {/* TEAM ERROR */}

            {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                    <p className="text-sm text-red-700">{error}</p>

                    <button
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
                        <Circle size={20} />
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
                            onClick={() => fetchAgents(true)}
                            disabled={refreshing}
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
                    <table className="w-full min-w-[850px] text-left">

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
                                    <td
                                        colSpan="6"
                                        className="p-10 text-center text-sm text-slate-500"
                                    >
                                        Unable to display team members.
                                    </td>
                                </tr>
                            ) : filteredAgents.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan="6"
                                        className="p-10 text-center text-sm text-slate-500"
                                    >
                                        No team members found.
                                    </td>
                                </tr>
                            ) : (
                                filteredAgents.map((agent) => (
                                    <tr
                                        key={agent.membershipId}
                                        className="hover:bg-slate-50"
                                    >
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

                                        <td className="px-5 py-4">
                                            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium capitalize text-indigo-700">
                                                {agent.role}
                                            </span>
                                        </td>

                                        <td className="px-5 py-4">
                                            <span
                                                className={`inline-flex items-center gap-1.5 text-xs font-medium capitalize ${getStatusStyle(agent.membershipStatus)}`}
                                            >
                                                <Circle size={7} fill="currentColor" />
                                                {agent.membershipStatus}
                                            </span>
                                        </td>

                                        <td className="px-5 py-4 text-sm text-slate-500">
                                            Property member
                                        </td>

                                        <td className="px-5 py-4 text-xs text-slate-500">
                                            {formatDate(agent.joinedAt)}
                                        </td>

                                        <td className="px-5 py-4">
                                            {canManageAgents && agent.role === 'agent' && (
                                                <button
                                                    type="button"
                                                    onClick={() => openAssignmentModal(agent)}
                                                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-indigo-200 px-3 py-2 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50"
                                                >
                                                    <Settings2 size={14} />
                                                    Assign Properties
                                                </button>
                                            )}

                                            {canManageAgents && agent.role === 'admin' && (
                                                <span className="text-xs text-slate-400">
                                                    Administrator
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}

                        </tbody>
                    </table>
                </div>
            </div>


            {/* PENDING INVITATIONS - ADMIN ONLY */}

            {canManageAgents && (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">

                    <div className="flex items-center justify-between border-b border-slate-100 p-5">
                        <div>
                            <h2 className="font-semibold text-slate-900">
                                Pending Invitations
                            </h2>

                            <p className="mt-1 text-xs text-slate-500">
                                People invited to join this property
                            </p>
                        </div>

                        <button
                            onClick={fetchInvitations}
                            disabled={invitationsLoading}
                            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                            title="Refresh invitations"
                        >
                            <RefreshCw
                                size={17}
                                className={invitationsLoading ? 'animate-spin' : ''}
                            />
                        </button>
                    </div>

                    {invitationError && (
                        <div className="border-b border-red-100 bg-red-50 px-5 py-3">
                            <p className="text-sm text-red-700">
                                {invitationError}
                            </p>
                        </div>
                    )}

                    {invitationsLoading ? (
                        <div className="p-8 text-center text-sm text-slate-500">
                            Loading invitations...
                        </div>
                    ) : invitations.length === 0 ? (
                        <div className="p-10 text-center">
                            <Mail size={25} className="mx-auto text-slate-300" />

                            <p className="mt-3 text-sm font-medium text-slate-600">
                                No pending invitations
                            </p>

                            <p className="mt-1 text-xs text-slate-400">
                                Invitations you create will appear here.
                            </p>
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-100">

                            {invitations.map((invitation) => (
                                <div
                                    key={invitation.invitationId}
                                    className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
                                >
                                    <div className="flex items-center gap-3">
                                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-50 text-amber-600">
                                            <Clock size={19} />
                                        </div>

                                        <div>
                                            <p className="text-sm font-semibold text-slate-800">
                                                {invitation.email}
                                            </p>

                                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                                <span className="capitalize">
                                                    {invitation.role}
                                                </span>

                                                <span>•</span>

                                                <span>
                                                    Expires {formatDate(invitation.expiresAt)}
                                                </span>
                                            </div>

                                            {invitation.invitedBy && (
                                                <p className="mt-1 text-xs text-slate-400">
                                                    Invited by {invitation.invitedBy.name}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() =>
                                            handleRevokeInvitation(
                                                invitation.invitationId
                                            )
                                        }
                                        disabled={
                                            revokingId === invitation.invitationId
                                        }
                                        className="flex items-center justify-center gap-2 self-start rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 sm:self-center"
                                    >
                                        {revokingId === invitation.invitationId ? (
                                            <RefreshCw size={14} className="animate-spin" />
                                        ) : (
                                            <Trash2 size={14} />
                                        )}

                                        Revoke
                                    </button>
                                </div>
                            ))}

                        </div>
                    )}
                </div>
            )}


            {/* PROPERTY ASSIGNMENT MODAL */}

            {canManageAgents && showAssignmentModal && selectedAgent && (
                <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">

                    <div className="my-8 w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-xl">

                        {/* Modal header */}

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
                                disabled={
                                    assigningProperties ||
                                    loadingAgentProperties
                                }
                                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 disabled:opacity-50"
                            >
                                <X size={19} />
                            </button>
                        </div>


                        <form onSubmit={handleAssignProperties}>

                            <div className="space-y-5 p-5">

                                {/* Selected agent */}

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

                                    <span className="ml-auto rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-medium capitalize text-indigo-700">
                                        Agent
                                    </span>
                                </div>


                                {/* Property selection */}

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

                                            <p className="mt-1 text-xs text-slate-400">
                                                Create or activate a property first.
                                            </p>
                                        </div>
                                    ) : (
                                        <div className="max-h-64 space-y-2 overflow-y-auto pr-1">

                                            {activeProperties.map((property) => {
                                                const propertyId = String(
                                                    property.propertyId
                                                );

                                                const isSelected =
                                                    selectedPropertyIds.includes(
                                                        propertyId
                                                    );

                                                return (
                                                    <label
                                                        key={propertyId}
                                                        className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition ${
                                                            isSelected
                                                                ? 'border-indigo-300 bg-indigo-50'
                                                                : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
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
                                                                handlePropertySelection(
                                                                    propertyId
                                                                )
                                                            }
                                                            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                                        />

                                                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-indigo-600">
                                                            <Globe size={19} />
                                                        </div>

                                                        <div className="min-w-0 flex-1">
                                                            <p className="truncate text-sm font-semibold text-slate-800">
                                                                {property.propertyName}
                                                            </p>

                                                            <p className="mt-1 truncate text-xs text-slate-500">
                                                                {property.websiteUrl ||
                                                                    'Website URL not available'}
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


                                {/* Assignment information */}

                                <div className="rounded-lg border border-blue-100 bg-blue-50 p-3">
                                    <p className="text-xs leading-5 text-blue-800">
                                        Checked websites will be accessible to this agent.
                                        Unchecked websites will have their access removed.
                                        Changes only affect properties you are authorized to manage.
                                    </p>
                                </div>


                                {/* Assignment error */}

                                {assignmentError && (
                                    <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                                        <p className="text-sm text-red-700">
                                            {assignmentError}
                                        </p>
                                    </div>
                                )}

                            </div>


                            {/* Modal footer */}

                            <div className="flex justify-end gap-3 border-t border-slate-100 bg-slate-50 p-5">

                                <button
                                    type="button"
                                    onClick={closeAssignmentModal}
                                    disabled={
                                        assigningProperties ||
                                        loadingAgentProperties
                                    }
                                    className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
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
                                    className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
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


            {/* INVITE MEMBER MODAL - ADMIN ONLY */}

            {canManageAgents && showInviteModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">

                    <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">

                        <div className="flex items-center justify-between border-b border-slate-100 p-5">
                            <div>
                                <h2 className="text-lg font-bold text-slate-900">
                                    Invite Team Member
                                </h2>

                                <p className="mt-1 text-xs text-slate-500">
                                    Add someone to your property team.
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowInviteModal(false)}
                                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
                            >
                                <X size={19} />
                            </button>
                        </div>


                        <form
                            onSubmit={handleSendInvitation}
                            className="space-y-5 p-5"
                        >

                            <div>
                                <label className="mb-2 block text-sm font-medium text-slate-700">
                                    Email Address
                                </label>

                                <input
                                    type="email"
                                    required
                                    value={inviteEmail}
                                    onChange={(e) =>
                                        setInviteEmail(e.target.value)
                                    }
                                    placeholder="name@example.com"
                                    className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                                />
                            </div>


                            <div>
                                <label className="mb-2 block text-sm font-medium text-slate-700">
                                    Select Role
                                </label>

                                <select
                                    value={inviteRole}
                                    onChange={(e) =>
                                        setInviteRole(e.target.value)
                                    }
                                    className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                                >
                                    <option value="agent">Agent</option>
                                    <option value="admin">Administrator</option>
                                </select>

                                <p className="mt-2 text-xs text-slate-400">
                                    Administrators can manage team members and property settings.
                                </p>
                            </div>


                            {invitationError && (
                                <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                                    {invitationError}
                                </div>
                            )}


                            <div className="flex justify-end gap-3 pt-2">

                                <button
                                    type="button"
                                    onClick={() => setShowInviteModal(false)}
                                    className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    disabled={sendingInvitation}
                                    className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                                >
                                    {sendingInvitation ? (
                                        <RefreshCw
                                            size={16}
                                            className="animate-spin"
                                        />
                                    ) : (
                                        <Send size={16} />
                                    )}

                                    {sendingInvitation
                                        ? 'Sending...'
                                        : 'Send Invitation'}
                                </button>

                            </div>

                        </form>
                    </div>
                </div>
            )}


            {/* DEVELOPMENT TOKEN DISPLAY */}

            {createdToken && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">

                    <div className="flex items-center gap-2">
                        <ShieldCheck size={18} className="text-amber-700" />

                        <h3 className="text-sm font-semibold text-amber-900">
                            Development Invitation Token
                        </h3>
                    </div>

                    <p className="mt-2 text-xs text-amber-800">
                        Your backend returned this token in development mode.
                        Keep it private. It is not an invitation link.
                    </p>

                    <div className="mt-3 flex items-center gap-2">
                        <input
                            readOnly
                            value={createdToken}
                            className="min-w-0 flex-1 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs text-slate-700"
                        />

                        <button
                            type="button"
                            onClick={handleCopyToken}
                            className="flex items-center gap-2 rounded-lg bg-amber-700 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-800"
                        >
                            {copied ? (
                                <Check size={14} />
                            ) : (
                                <Copy size={14} />
                            )}

                            {copied ? 'Copied' : 'Copy'}
                        </button>
                    </div>
                </div>
            )}

        </div>
    );
};

export default AgentsPage;
