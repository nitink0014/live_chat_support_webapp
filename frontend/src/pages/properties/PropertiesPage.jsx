
import { useMemo, useState } from 'react';

import {
    Globe,
    Plus,
    ExternalLink,
    Search,
    Circle,
    X,
    Trash2,
    ShieldCheck,
    Loader2,
    Pencil,
    Copy,
    Code,
    Check,
    RefreshCw,
} from 'lucide-react';

import { useProperty } from '../../context/PropertyContext';

import {
    createProperty,
    updateProperty,
} from '../../services/propertyService';

import {
    getWidget,
    createWidget,
} from '../../services/widgetService';

const PropertiesPage = () => {
    const {
        properties,
        refreshProperties,
        changePropertyStatus,
        removePropertyPermanently,
        propertiesLoading,
        propertiesError,
        organizationId,
        role,
    } = useProperty();

    const [search, setSearch] = useState('');

    // Property status
    const [updatingPropertyId, setUpdatingPropertyId] = useState(null);
    const [statusMessage, setStatusMessage] = useState('');
    const [statusError, setStatusError] = useState('');

    // Permanent deletion
    const [deletingPropertyId, setDeletingPropertyId] = useState(null);
    const [deleteMessage, setDeleteMessage] = useState('');
    const [deleteError, setDeleteError] = useState('');

    // Domain modal
    const [domainModalOpen, setDomainModalOpen] = useState(false);
    const [selectedPropertyForDomains, setSelectedPropertyForDomains] =
        useState(null);

    const [domains, setDomains] = useState([]);
    const [domainInput, setDomainInput] = useState('');
    const [savingDomains, setSavingDomains] = useState(false);
    const [domainError, setDomainError] = useState('');
    const [domainSuccess, setDomainSuccess] = useState('');

    // Property creation modal
    const [addModalOpen, setAddModalOpen] = useState(false);
    const [savingProperty, setSavingProperty] = useState(false);
    const [propertyError, setPropertyError] = useState('');

    const [newProperty, setNewProperty] = useState({
        name: '',
        websiteUrl: '',
        timezone: 'UTC',
    });

    // Installation script modal
    const [scriptModalOpen, setScriptModalOpen] = useState(false);
    const [scriptLoading, setScriptLoading] = useState(false);
    const [scriptError, setScriptError] = useState('');
    const [installationScript, setInstallationScript] = useState('');
    const [scriptPropertyName, setScriptPropertyName] = useState('');
    const [scriptCopied, setScriptCopied] = useState(false);

    const [creatingWidgetFor, setCreatingWidgetFor] = useState(null);

    const canManageSettings = (property) =>
        Boolean(property?.permissions?.manageSettings);

    const canCreateProperty =
        role === 'admin' && Boolean(organizationId);

    // -----------------------------------------
    // FILTER PROPERTIES
    // -----------------------------------------

    const filteredProperties = useMemo(() => {
        return properties.filter((property) => {
            const searchableText = [
                property.propertyName,
                property.websiteUrl,
                ...(property.allowedDomains || []),
            ]
                .join(' ')
                .toLowerCase();

            return searchableText.includes(search.toLowerCase());
        });
    }, [properties, search]);

    // -----------------------------------------
    // STATISTICS
    // -----------------------------------------

    const activeCount = properties.filter(
        (property) => property.propertyStatus === 'active'
    ).length;

    const connectedCount = properties.filter(
        (property) =>
            property.propertyStatus === 'active' &&
            property.websiteUrl
    ).length;

    // -----------------------------------------
    // PROPERTY STATUS
    // -----------------------------------------

    const handlePropertyStatusChange = async (property) => {
        if (property.isDeleted) {
            setStatusError(
                'Deleted properties cannot be reactivated.'
            );
            return;
        }

        const newStatus =
            property.propertyStatus === 'active'
                ? 'inactive'
                : 'active';

        const action =
            newStatus === 'inactive'
                ? 'deactivate'
                : 'reactivate';

        const confirmed = window.confirm(
            `Are you sure you want to ${action} "${property.propertyName}"?`
        );

        if (!confirmed) return;

        try {
            setUpdatingPropertyId(property.propertyId);
            setStatusError('');
            setStatusMessage('');

            await changePropertyStatus(
                property.propertyId,
                newStatus
            );

            setStatusMessage(
                newStatus === 'inactive'
                    ? `${property.propertyName} has been deactivated successfully.`
                    : `${property.propertyName} has been reactivated successfully.`
            );
        } catch (error) {
            console.error('Property status update error:', error);

            setStatusError(
                error.response?.data?.message ||
                error.message ||
                'Unable to update property status.'
            );
        } finally {
            setUpdatingPropertyId(null);
        }
    };

    // -----------------------------------------
    // PERMANENT PROPERTY DELETION
    // -----------------------------------------

    const handleDeleteProperty = async (property) => {
        if (property.role !== 'admin') {
            setDeleteError(
                'Only property admins can permanently delete a website.'
            );
            return;
        }

        const confirmed = window.confirm(
            `WARNING: Permanently delete "${property.propertyName}"?\n\n` +
            'The following data will be permanently deleted:\n\n' +
            '1. Property\n' +
            '2. Widget and public key\n' +
            '3. All visitors\n' +
            '4. All conversations\n' +
            '5. All messages\n' +
            '6. Property memberships\n\n' +
            'Agent accounts and the organization will NOT be deleted.\n\n' +
            'This action cannot be undone.'
        );

        if (!confirmed) return;

        try {
            setDeletingPropertyId(property.propertyId);

            setDeleteError('');
            setDeleteMessage('');

            setStatusError('');
            setStatusMessage('');

            // Call permanent deletion from PropertyContext.
            await removePropertyPermanently(property.propertyId);

            setDeleteMessage(
                `${property.propertyName} and its associated data have been permanently deleted.`
            );

            // Close the domain modal if it belongs to this property.
            if (
                selectedPropertyForDomains &&
                String(selectedPropertyForDomains.propertyId) ===
                    String(property.propertyId)
            ) {
                setDomainModalOpen(false);
                setSelectedPropertyForDomains(null);
                setDomains([]);
                setDomainInput('');
            }

            // Close the installation modal if it belongs to this property.
            if (scriptPropertyName === property.propertyName) {
                setScriptModalOpen(false);
                setInstallationScript('');
                setScriptError('');
                setScriptCopied(false);
            }

        } catch (error) {
            console.error(
                'Permanent property deletion error:',
                error
            );

            setDeleteError(
                error.response?.data?.message ||
                error.message ||
                'Unable to permanently delete this property.'
            );
        } finally {
            setDeletingPropertyId(null);
        }
    };

    // -----------------------------------------
    // WIDGET PRODUCTION CONFIGURATION
    // -----------------------------------------

    const getLoaderUrl = () => {
        return (
            import.meta.env.VITE_WIDGET_LOADER_URL ||
            'https://live-chat-support-webapp.vercel.app/widget-loader.js'
        ).replace(/\/+$/, '');
    };

    const getApiUrl = () => {
        return (
            import.meta.env.VITE_API_URL ||
            'https://live-chat-support-webapp.onrender.com/api'
        ).replace(/\/+$/, '');
    };

    const getSocketUrl = () => {
        return (
            import.meta.env.VITE_SOCKET_URL ||
            'https://live-chat-support-webapp.onrender.com'
        ).replace(/\/+$/, '');
    };

    const buildInstallationScript = (publicKey) => {
        const loaderUrl = getLoaderUrl();
        const apiUrl = getApiUrl();
        const socketUrl = getSocketUrl();

        return `<script
    src="${loaderUrl}"
    data-widget-key="${publicKey}"
    data-api-url="${apiUrl}"
    data-socket-url="${socketUrl}"
    async
></script>`;
    };

    // -----------------------------------------
    // DOMAIN MANAGEMENT
    // -----------------------------------------

    const openDomainModal = (property) => {
        setSelectedPropertyForDomains(property);
        setDomains(property.allowedDomains || []);
        setDomainInput('');
        setDomainError('');
        setDomainSuccess('');
        setDomainModalOpen(true);
    };

    const closeDomainModal = () => {
        if (savingDomains) return;

        setDomainModalOpen(false);
        setSelectedPropertyForDomains(null);
        setDomains([]);
        setDomainInput('');
        setDomainError('');
        setDomainSuccess('');
    };

    const normalizeDomain = (value) => {
        const trimmedValue = value.trim();

        if (!trimmedValue) {
            throw new Error('Please enter a domain.');
        }

        let parsedUrl;

        try {
            parsedUrl = new URL(
                trimmedValue.includes('://')
                    ? trimmedValue
                    : `https://${trimmedValue}`
            );
        } catch {
            throw new Error('Please enter a valid domain.');
        }

        if (
            !['http:', 'https:'].includes(parsedUrl.protocol) ||
            parsedUrl.username ||
            parsedUrl.password ||
            parsedUrl.pathname !== '/' ||
            parsedUrl.search ||
            parsedUrl.hash
        ) {
            throw new Error('Please enter a valid domain.');
        }

        // Preserve port numbers for local development.
        return parsedUrl.host.toLowerCase();
    };

    const handleAddDomain = () => {
        try {
            setDomainError('');

            const normalizedDomain = normalizeDomain(domainInput);

            if (domains.includes(normalizedDomain)) {
                setDomainError(
                    'This domain has already been added.'
                );
                return;
            }

            setDomains((previous) => [
                ...previous,
                normalizedDomain,
            ]);

            setDomainInput('');
        } catch (error) {
            setDomainError(error.message);
        }
    };

    const handleRemoveDomain = (domainToRemove) => {
        if (domains.length <= 1) {
            setDomainError(
                'At least one allowed domain is required.'
            );
            return;
        }

        setDomains((previous) =>
            previous.filter(
                (domain) => domain !== domainToRemove
            )
        );

        setDomainError('');
    };

    const handleSaveDomains = async () => {
        if (!selectedPropertyForDomains) return;

        if (domains.length === 0) {
            setDomainError(
                'At least one allowed domain is required.'
            );
            return;
        }

        try {
            setSavingDomains(true);
            setDomainError('');
            setDomainSuccess('');

            await updateProperty(
                selectedPropertyForDomains.propertyId,
                { allowedDomains: domains }
            );

            await refreshProperties();

            setDomainSuccess(
                'Allowed domains updated successfully.'
            );
        } catch (error) {
            setDomainError(
                error.response?.data?.message ||
                error.message ||
                'Unable to update allowed domains.'
            );
        } finally {
            setSavingDomains(false);
        }
    };

    // -----------------------------------------
    // WIDGET INSTALLATION SCRIPT
    // -----------------------------------------

    const openInstallationScript = async (
        property,
        allowCreate = true
    ) => {
        try {
            setScriptLoading(true);
            setScriptError('');
            setInstallationScript('');
            setScriptPropertyName(property.propertyName);
            setScriptCopied(false);
            setScriptModalOpen(true);

            let widgetData;

            // First check whether a widget already exists.
            try {
                widgetData = await getWidget(property.propertyId);
            } catch (error) {
                if (
                    error.response?.status !== 404 ||
                    !allowCreate
                ) {
                    throw error;
                }

                // No widget exists, so create one.
                const created = await createWidget(
                    property.propertyId,
                    `${property.propertyName} Chat Widget`
                );

                widgetData = created;
            }

            const publicKey =
                widgetData?.widget?.publicKey ||
                widgetData?.publicKey;

            if (!publicKey) {
                throw new Error(
                    'Widget was created, but its public key was not returned by the server.'
                );
            }

            const script = buildInstallationScript(publicKey);

            setInstallationScript(script);

        } catch (error) {
            console.error(
                'Widget installation script error:',
                error
            );

            setScriptError(
                error.response?.data?.message ||
                error.message ||
                'Unable to generate the installation script.'
            );
        } finally {
            setScriptLoading(false);
        }
    };

    const handleCopyScript = async () => {
        try {
            await navigator.clipboard.writeText(
                installationScript
            );

            setScriptCopied(true);

            setTimeout(() => {
                setScriptCopied(false);
            }, 2000);
        } catch {
            setScriptError(
                'Unable to copy automatically. Please select and copy the script manually.'
            );
        }
    };

    const closeScriptModal = () => {
        if (scriptLoading) return;

        setScriptModalOpen(false);
        setInstallationScript('');
        setScriptError('');
        setScriptCopied(false);
    };

    // -----------------------------------------
    // CREATE PROPERTY + WIDGET
    // -----------------------------------------

    const handleCreateProperty = async (event) => {
        event.preventDefault();

        if (!organizationId) {
            setPropertyError(
                'No organization is selected. Select a property first.'
            );
            return;
        }

        try {
            setSavingProperty(true);
            setPropertyError('');

            // Step 1: Create property.
            const response = await createProperty(
                organizationId,
                newProperty
            );

            const createdProperty = response?.property;

            const propertyId =
                createdProperty?.propertyId ||
                createdProperty?._id;

            if (!propertyId) {
                throw new Error(
                    'Property was created, but its ID was not returned.'
                );
            }

            // Step 2: Refresh property list.
            await refreshProperties();

            // Step 3: Close property form.
            setAddModalOpen(false);

            setNewProperty({
                name: '',
                websiteUrl: '',
                timezone: 'UTC',
            });

            // Step 4: Prepare property data for script modal.
            const propertyForScript = {
                propertyId,
                propertyName:
                    createdProperty.propertyName ||
                    createdProperty.name ||
                    newProperty.name,
            };

            // Step 5: Automatically create widget and show script.
            await openInstallationScript(
                propertyForScript,
                true
            );

        } catch (error) {
            console.error('Create property error:', error);

            setPropertyError(
                error.response?.data?.message ||
                error.message ||
                'Unable to create property.'
            );
        } finally {
            setSavingProperty(false);
        }
    };

    // -----------------------------------------
    // RETRIEVE SCRIPT FOR EXISTING PROPERTY
    // -----------------------------------------

    const handleGetExistingScript = async (property) => {
        setCreatingWidgetFor(property.propertyId);

        await openInstallationScript(property, true);

        setCreatingWidgetFor(null);
    };

    // -----------------------------------------
    // LOADING STATE
    // -----------------------------------------

    if (propertiesLoading) {
        return (
            <div className="flex min-h-64 items-center justify-center">
                <Loader2
                    className="animate-spin text-indigo-600"
                    size={28}
                />
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-7xl space-y-6">

            {/* HEADER */}
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">
                        Properties
                    </h1>

                    <p className="mt-1 text-sm text-slate-500">
                        Manage websites, allowed domains and widget installation scripts.
                    </p>
                </div>

                {canCreateProperty && (
                    <button
                        onClick={() => {
                            setPropertyError('');
                            setAddModalOpen(true);
                        }}
                        className="flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                    >
                        <Plus size={17} />
                        Add Property
                    </button>
                )}
            </div>

            {/* ERROR MESSAGES */}
            {propertiesError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    {propertiesError}
                </div>
            )}

            {statusMessage && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
                    {statusMessage}
                </div>
            )}

            {statusError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    {statusError}
                </div>
            )}

            {deleteMessage && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
                    {deleteMessage}
                </div>
            )}

            {deleteError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    {deleteError}
                </div>
            )}

            {/* STATISTICS */}
            <div className="grid gap-4 sm:grid-cols-3">
                {[
                    {
                        title: 'Total Properties',
                        value: properties.length,
                    },
                    {
                        title: 'Active Properties',
                        value: activeCount,
                    },
                    {
                        title: 'Connected Websites',
                        value: connectedCount,
                    },
                ].map((item) => (
                    <div
                        key={item.title}
                        className="rounded-xl border border-slate-200 bg-white p-5"
                    >
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                            <Globe size={20} />
                        </div>

                        <p className="mt-4 text-sm text-slate-500">
                            {item.title}
                        </p>

                        <p className="mt-1 text-2xl font-bold text-slate-900">
                            {item.value}
                        </p>
                    </div>
                ))}
            </div>

            {/* PROPERTY LIST */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">

                <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
                    <div>
                        <h2 className="font-semibold text-slate-900">
                            Your Websites
                        </h2>

                        <p className="mt-1 text-xs text-slate-500">
                            Websites registered in your organization
                        </p>
                    </div>

                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                        <Search
                            size={16}
                            className="text-slate-400"
                        />

                        <input
                            value={search}
                            onChange={(event) =>
                                setSearch(event.target.value)
                            }
                            placeholder="Search properties..."
                            className="w-full text-sm outline-none sm:w-56"
                        />
                    </div>
                </div>

                <div className="divide-y divide-slate-100">

                    {filteredProperties.map((property) => {
                        const active =
                            property.propertyStatus === 'active';

                        const isDeleted =
                            property.isDeleted === true;

                        const isUpdating =
                            updatingPropertyId === property.propertyId;

                        const isDeleting =
                            deletingPropertyId === property.propertyId;

                        return (
                            <div
                                key={property.propertyId}
                                className="flex flex-col justify-between gap-4 p-5 transition hover:bg-slate-50 xl:flex-row xl:items-center"
                            >
                                <div className="flex items-center gap-3">
                                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                                        <Globe size={21} />
                                    </div>

                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-slate-800">
                                            {property.propertyName}
                                        </p>

                                        <a
                                            href={property.websiteUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="mt-1 flex items-center gap-1 break-all text-xs text-slate-400 hover:text-indigo-600"
                                        >
                                            {property.websiteUrl}
                                            <ExternalLink size={11} />
                                        </a>

                                        <p className="mt-1 text-xs text-slate-400">
                                            {(property.allowedDomains || []).length}
                                            {' '}allowed domains
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">

                                    {/* STATUS */}
                                    <span
                                        className={`mr-2 flex items-center gap-1.5 text-xs font-medium ${
                                            active
                                                ? 'text-emerald-600'
                                                : 'text-slate-400'
                                        }`}
                                    >
                                        <Circle
                                            size={7}
                                            fill="currentColor"
                                        />

                                        {isDeleted
                                            ? 'Deleted'
                                            : property.propertyStatus}
                                    </span>

                                    {/* INSTALLATION SCRIPT */}
                                    <button
                                        onClick={() =>
                                            handleGetExistingScript(property)
                                        }
                                        disabled={
                                            creatingWidgetFor === property.propertyId ||
                                            !active ||
                                            isDeleted ||
                                            isDeleting
                                        }
                                        className="flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        {creatingWidgetFor === property.propertyId ? (
                                            <Loader2
                                                size={14}
                                                className="animate-spin"
                                            />
                                        ) : (
                                            <Code size={14} />
                                        )}

                                        Installation Script
                                    </button>

                                    {/* ALLOWED DOMAINS */}
                                    <button
                                        onClick={() =>
                                            openDomainModal(property)
                                        }
                                        disabled={isDeleted || isDeleting}
                                        className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        <ShieldCheck size={15} />

                                        Allowed Domains

                                        {canManageSettings(property) && (
                                            <Pencil size={12} />
                                        )}
                                    </button>

                                    {/* DEACTIVATE / REACTIVATE */}
                                    {property.role === 'admin' && !isDeleted && (
                                        <button
                                            onClick={() =>
                                                handlePropertyStatusChange(property)
                                            }
                                            disabled={isUpdating || isDeleting}
                                            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                                active
                                                    ? 'border-red-200 text-red-600 hover:bg-red-50'
                                                    : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50'
                                            }`}
                                        >
                                            {isUpdating ? (
                                                <Loader2
                                                    size={14}
                                                    className="animate-spin"
                                                />
                                            ) : (
                                                <RefreshCw size={14} />
                                            )}

                                            {isUpdating
                                                ? 'Updating...'
                                                : active
                                                    ? 'Deactivate'
                                                    : 'Reactivate'}
                                        </button>
                                    )}

                                    {/* PERMANENT DELETE */}
                                    {property.role === 'admin' && (
                                        <button
                                            onClick={() =>
                                                handleDeleteProperty(property)
                                            }
                                            disabled={
                                                isDeleting ||
                                                isUpdating ||
                                                deletingPropertyId !== null
                                            }
                                            className="flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            {isDeleting ? (
                                                <Loader2
                                                    size={14}
                                                    className="animate-spin"
                                                />
                                            ) : (
                                                <Trash2 size={14} />
                                            )}

                                            {isDeleting
                                                ? 'Deleting...'
                                                : 'Delete Website'}
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}

                    {filteredProperties.length === 0 && (
                        <p className="p-8 text-center text-sm text-slate-500">
                            {properties.length === 0
                                ? 'No properties have been added yet.'
                                : 'No properties found.'}
                        </p>
                    )}
                </div>
            </div>

            {/* ALLOWED DOMAINS MODAL */}
            {domainModalOpen && selectedPropertyForDomains && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                    <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl">

                        <div className="flex items-center justify-between border-b border-slate-100 p-5">
                            <div>
                                <h2 className="font-semibold text-slate-900">
                                    Allowed Domains
                                </h2>

                                <p className="mt-1 text-xs text-slate-500">
                                    {selectedPropertyForDomains.propertyName}
                                </p>
                            </div>

                            <button
                                onClick={closeDomainModal}
                                disabled={savingDomains}
                                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
                            >
                                <X size={19} />
                            </button>
                        </div>

                        <div className="space-y-5 p-5">

                            <div className="rounded-lg bg-indigo-50 p-3 text-xs leading-5 text-indigo-700">
                                Only websites listed here can load this
                                property's chat widget. Enter a hostname,
                                such as example.com or 127.0.0.1:5500.
                            </div>

                            <div>
                                <label className="mb-2 block text-sm font-medium text-slate-700">
                                    Add a domain
                                </label>

                                <div className="flex gap-2">
                                    <input
                                        value={domainInput}
                                        onChange={(event) =>
                                            setDomainInput(event.target.value)
                                        }
                                        onKeyDown={(event) => {
                                            if (event.key === 'Enter') {
                                                event.preventDefault();
                                                handleAddDomain();
                                            }
                                        }}
                                        placeholder="example.com"
                                        disabled={!canManageSettings(selectedPropertyForDomains)}
                                        className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                                    />

                                    <button
                                        onClick={handleAddDomain}
                                        disabled={!canManageSettings(selectedPropertyForDomains)}
                                        className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        <Plus size={16} />
                                        Add
                                    </button>
                                </div>
                            </div>

                            <div>
                                <p className="mb-2 text-sm font-medium text-slate-700">
                                    Registered domains ({domains.length})
                                </p>

                                <div className="max-h-52 space-y-2 overflow-y-auto">
                                    {domains.map((domain) => (
                                        <div
                                            key={domain}
                                            className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5"
                                        >
                                            <div className="flex min-w-0 items-center gap-2">
                                                <Globe
                                                    size={15}
                                                    className="shrink-0 text-slate-400"
                                                />

                                                <span className="break-all text-sm text-slate-700">
                                                    {domain}
                                                </span>
                                            </div>

                                            {canManageSettings(selectedPropertyForDomains) && (
                                                <button
                                                    onClick={() =>
                                                        handleRemoveDomain(domain)
                                                    }
                                                    className="ml-2 shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                                    title="Remove domain"
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            )}
                                        </div>
                                    ))}

                                    {domains.length === 0 && (
                                        <p className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-sm text-slate-400">
                                            No allowed domains configured.
                                        </p>
                                    )}
                                </div>
                            </div>

                            {domainError && (
                                <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
                                    {domainError}
                                </p>
                            )}

                            {domainSuccess && (
                                <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
                                    {domainSuccess}
                                </p>
                            )}

                            <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                                <button
                                    onClick={closeDomainModal}
                                    disabled={savingDomains}
                                    className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                                >
                                    Close
                                </button>

                                {canManageSettings(selectedPropertyForDomains) && (
                                    <button
                                        onClick={handleSaveDomains}
                                        disabled={savingDomains}
                                        className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                                    >
                                        {savingDomains && (
                                            <Loader2
                                                size={15}
                                                className="animate-spin"
                                            />
                                        )}

                                        Save Changes
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ADD PROPERTY MODAL */}
            {addModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                    <form
                        onSubmit={handleCreateProperty}
                        className="w-full max-w-md space-y-5 rounded-2xl bg-white p-6 shadow-xl"
                    >
                        <div className="flex items-center justify-between">
                            <h2 className="text-lg font-semibold text-slate-900">
                                Add Property
                            </h2>

                            <button
                                type="button"
                                onClick={() => setAddModalOpen(false)}
                                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
                            >
                                <X size={19} />
                            </button>
                        </div>

                        <div>
                            <label className="mb-1.5 block text-sm font-medium text-slate-700">
                                Property Name
                            </label>

                            <input
                                required
                                minLength={2}
                                maxLength={100}
                                value={newProperty.name}
                                onChange={(event) =>
                                    setNewProperty((previous) => ({
                                        ...previous,
                                        name: event.target.value,
                                    }))
                                }
                                placeholder="Main Website"
                                className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                            />
                        </div>

                        <div>
                            <label className="mb-1.5 block text-sm font-medium text-slate-700">
                                Website URL
                            </label>

                            <input
                                required
                                type="url"
                                value={newProperty.websiteUrl}
                                onChange={(event) =>
                                    setNewProperty((previous) => ({
                                        ...previous,
                                        websiteUrl: event.target.value,
                                    }))
                                }
                                placeholder="https://example.com"
                                className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                            />
                        </div>

                        {propertyError && (
                            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
                                {propertyError}
                            </p>
                        )}

                        <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                            <button
                                type="button"
                                onClick={() => setAddModalOpen(false)}
                                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600"
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                disabled={savingProperty}
                                className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                            >
                                {savingProperty && (
                                    <Loader2
                                        size={15}
                                        className="animate-spin"
                                    />
                                )}

                                {savingProperty
                                    ? 'Creating...'
                                    : 'Create Property'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* INSTALLATION SCRIPT MODAL */}
            {scriptModalOpen && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
                    <div className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl">

                        <div className="flex items-center justify-between border-b border-slate-100 p-5">
                            <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                                    <Code size={21} />
                                </div>

                                <div>
                                    <h2 className="font-semibold text-slate-900">
                                        Install Chat Widget
                                    </h2>

                                    <p className="mt-1 text-xs text-slate-500">
                                        {scriptPropertyName}
                                    </p>
                                </div>
                            </div>

                            <button
                                onClick={closeScriptModal}
                                disabled={scriptLoading}
                                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
                            >
                                <X size={19} />
                            </button>
                        </div>

                        <div className="space-y-5 p-5">

                            {scriptLoading ? (
                                <div className="flex min-h-44 flex-col items-center justify-center gap-3">
                                    <Loader2
                                        size={30}
                                        className="animate-spin text-indigo-600"
                                    />

                                    <p className="text-sm text-slate-500">
                                        Preparing your installation script...
                                    </p>
                                </div>
                            ) : scriptError ? (
                                <div className="space-y-4">
                                    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                                        {scriptError}
                                    </div>

                                    <p className="text-xs text-slate-500">
                                        Your property may already have been created.
                                        You can close this window and use the
                                        Installation Script button on the property
                                        to try again.
                                    </p>
                                </div>
                            ) : installationScript ? (
                                <>
                                    <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
                                        <div className="flex items-center gap-2 font-semibold">
                                            <Check size={17} />
                                            Your widget is ready!
                                        </div>

                                        <p className="mt-1 text-xs">
                                            Copy this code and paste it before
                                            the closing body tag of your website.
                                        </p>
                                    </div>

                                    <div>
                                        <div className="mb-2 flex items-center justify-between">
                                            <label className="text-sm font-medium text-slate-700">
                                                Installation Code
                                            </label>

                                            <span className="text-xs text-slate-400">
                                                HTML
                                            </span>
                                        </div>

                                        <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 text-xs leading-6 text-emerald-300">
                                            <code>{installationScript}</code>
                                        </pre>
                                    </div>

                                    <button
                                        onClick={handleCopyScript}
                                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
                                    >
                                        {scriptCopied ? (
                                            <>
                                                <Check size={17} />
                                                Copied Successfully
                                            </>
                                        ) : (
                                            <>
                                                <Copy size={17} />
                                                Copy Installation Script
                                            </>
                                        )}
                                    </button>

                                    <div className="rounded-lg border border-slate-200 p-4">
                                        <p className="text-sm font-semibold text-slate-800">
                                            How to install?
                                        </p>

                                        <ol className="mt-2 list-inside list-decimal space-y-2 text-xs leading-5 text-slate-500">
                                            <li>
                                                Copy the installation script above.
                                            </li>
                                            <li>
                                                Open your website's HTML file.
                                            </li>
                                            <li>
                                                Paste the code before the closing{' '}
                                                <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-700">
                                                    &lt;/body&gt;
                                                </code>{' '}
                                                tag.
                                            </li>
                                            <li>
                                                Save and publish your website.
                                            </li>
                                        </ol>
                                    </div>
                                </>
                            ) : null}

                            {scriptError && (
                                <button
                                    onClick={() => {
                                        const property = properties.find(
                                            (item) =>
                                                item.propertyName === scriptPropertyName
                                        );

                                        if (property) {
                                            openInstallationScript(
                                                property,
                                                true
                                            );
                                        }
                                    }}
                                    className="flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                                >
                                    <RefreshCw size={15} />
                                    Try Again
                                </button>
                            )}
                        </div>

                        <div className="flex justify-end border-t border-slate-100 p-4">
                            <button
                                onClick={closeScriptModal}
                                disabled={scriptLoading}
                                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default PropertiesPage;
