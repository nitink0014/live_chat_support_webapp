
import { useEffect, useState } from 'react';
import {
    User,
    Shield,
    Save,
    Lock,
    Eye,
    EyeOff,
    CheckCircle,
    AlertCircle,
} from 'lucide-react';

import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const SettingsPage = () => {
    const { user, refreshUser } = useAuth();

    const [activeTab, setActiveTab] = useState('profile');

    const [profile, setProfile] = useState({
        name: '',
        email: '',
    });

    const [password, setPassword] = useState({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
    });

    const [showPasswords, setShowPasswords] = useState({
        current: false,
        new: false,
        confirm: false,
    });

    const [profileLoading, setProfileLoading] = useState(false);
    const [passwordLoading, setPasswordLoading] = useState(false);

    const [profileMessage, setProfileMessage] = useState(null);
    const [passwordMessage, setPasswordMessage] = useState(null);

    // Load logged-in user's details.
    useEffect(() => {
        if (user) {
            setProfile({
                name: user.name || '',
                email: user.email || '',
            });
        }
    }, [user]);

    const tabs = [
        { id: 'profile', label: 'My Profile', icon: User },
        { id: 'security', label: 'Security', icon: Shield },
    ];

    // Update Profile - supports independent name and email updates.
    const handleProfileSave = async (event) => {
        event.preventDefault();

        setProfileMessage(null);

        const currentName = (user?.name || '').trim();
        const currentEmail = (user?.email || '').trim().toLowerCase();

        const newName = profile.name.trim();
        const newEmail = profile.email.trim().toLowerCase();

        const updates = {};

        // Validate and update name only when changed.
        if (newName !== currentName) {
            if (newName.length < 2 || newName.length > 80) {
                setProfileMessage({
                    type: 'error',
                    text: 'Name must contain between 2 and 80 characters.',
                });
                return;
            }

            updates.name = newName;
        }

        // Validate and update email only when changed.
        if (newEmail !== currentEmail) {
            if (!newEmail) {
                setProfileMessage({
                    type: 'error',
                    text: 'Email address cannot be empty.',
                });
                return;
            }

            updates.email = newEmail;
        }

        // Check whether anything has changed.
        if (Object.keys(updates).length === 0) {
            setProfileMessage({
                type: 'error',
                text: 'No changes detected.',
            });
            return;
        }

        try {
            setProfileLoading(true);

            const response = await api.patch('/auth/profile', updates);

            // Refresh AuthContext with updated backend data.
            await refreshUser();

            // Update the profile fields with the backend response.
            if (response.data.user) {
                setProfile({
                    name: response.data.user.name || '',
                    email: response.data.user.email || '',
                });
            }

            setProfileMessage({
                type: 'success',
                text: 'Your profile has been updated successfully.',
            });

        } catch (error) {
            setProfileMessage({
                type: 'error',
                text:
                    error.response?.data?.message ||
                    'Unable to update your profile. Please try again.',
            });
        } finally {
            setProfileLoading(false);
        }
    };

    // Change Password
    const handlePasswordSave = async (event) => {
        event.preventDefault();

        setPasswordMessage(null);

        if (password.newPassword.length < 8) {
            setPasswordMessage({
                type: 'error',
                text: 'New password must contain at least 8 characters.',
            });
            return;
        }

        if (password.newPassword !== password.confirmPassword) {
            setPasswordMessage({
                type: 'error',
                text: 'New password and confirm password do not match.',
            });
            return;
        }

        try {
            setPasswordLoading(true);

            const response = await api.patch('/auth/change-password', {
                currentPassword: password.currentPassword,
                newPassword: password.newPassword,
                confirmPassword: password.confirmPassword,
            });

            setPasswordMessage({
                type: 'success',
                text:
                    response.data.message ||
                    'Password changed successfully.',
            });

            setPassword({
                currentPassword: '',
                newPassword: '',
                confirmPassword: '',
            });

        } catch (error) {
            setPasswordMessage({
                type: 'error',
                text:
                    error.response?.data?.message ||
                    'Unable to change password. Please try again.',
            });
        } finally {
            setPasswordLoading(false);
        }
    };

    const togglePasswordVisibility = (field) => {
        setShowPasswords((previous) => ({
            ...previous,
            [field]: !previous[field],
        }));
    };

    return (
        <div className="mx-auto max-w-7xl space-y-6">

            {/* Page Header */}
            <div>
                <h1 className="text-2xl font-bold text-slate-900">
                    Settings
                </h1>

                <p className="mt-1 text-sm text-slate-500">
                    Manage your profile and account security.
                </p>
            </div>

            <div className="grid gap-6 lg:grid-cols-[240px_1fr]">

                {/* Sidebar */}
                <aside className="h-fit rounded-xl border border-slate-200 bg-white p-3">
                    <nav className="space-y-1">
                        {tabs.map((tab) => {
                            const Icon = tab.icon;
                            const selected = activeTab === tab.id;

                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition ${
                                        selected
                                            ? 'bg-indigo-50 text-indigo-700'
                                            : 'text-slate-600 hover:bg-slate-50'
                                    }`}
                                >
                                    <Icon size={18} />
                                    {tab.label}
                                </button>
                            );
                        })}
                    </nav>
                </aside>

                {/* Main Content */}
                <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-7">

                    {/* PROFILE SETTINGS */}
                    {activeTab === 'profile' && (
                        <form
                            onSubmit={handleProfileSave}
                            className="space-y-6"
                        >
                            <div>
                                <h2 className="text-lg font-semibold text-slate-900">
                                    My Profile
                                </h2>

                                <p className="mt-1 text-sm text-slate-500">
                                    Manage your personal account information.
                                </p>
                            </div>

                            {/* Profile Avatar */}
                            <div className="flex items-center gap-4">
                                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-indigo-100 text-xl font-bold text-indigo-700">
                                    {profile.name
                                        .split(' ')
                                        .filter(Boolean)
                                        .map((word) => word[0])
                                        .join('')
                                        .slice(0, 2)
                                        .toUpperCase() || 'U'}
                                </div>

                                <div>
                                    <p className="font-semibold text-slate-800">
                                        {profile.name || 'Your Name'}
                                    </p>

                                    <p className="text-sm text-slate-500">
                                        {profile.email}
                                    </p>
                                </div>
                            </div>

                            {/* Profile Fields */}
                            <div className="grid gap-5 sm:grid-cols-2">

                                {/* Full Name */}
                                <div>
                                    <label className="mb-2 block text-sm font-medium text-slate-700">
                                        Full Name
                                    </label>

                                    <input
                                        type="text"
                                        value={profile.name}
                                        onChange={(e) => {
                                            setProfile({
                                                ...profile,
                                                name: e.target.value,
                                            });
                                            setProfileMessage(null);
                                        }}
                                        minLength={2}
                                        maxLength={80}
                                        className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                                    />
                                </div>

                                {/* Email Address */}
                                <div>
                                    <label className="mb-2 block text-sm font-medium text-slate-700">
                                        Email Address
                                    </label>

                                    <input
                                        type="email"
                                        value={profile.email}
                                        onChange={(e) => {
                                            setProfile({
                                                ...profile,
                                                email: e.target.value,
                                            });
                                            setProfileMessage(null);
                                        }}
                                        className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                                    />
                                </div>

                            </div>

                            {/* Profile Feedback */}
                            <FeedbackMessage message={profileMessage} />

                            {/* Save Button */}
                            <SaveButton
                                loading={profileLoading}
                                disabled={profileLoading}
                            />
                        </form>
                    )}

                    {/* SECURITY SETTINGS */}
                    {activeTab === 'security' && (
                        <form
                            onSubmit={handlePasswordSave}
                            className="space-y-6"
                        >
                            <div>
                                <h2 className="text-lg font-semibold text-slate-900">
                                    Security Settings
                                </h2>

                                <p className="mt-1 text-sm text-slate-500">
                                    Update your password to keep your account secure.
                                </p>
                            </div>

                            <div className="max-w-xl space-y-5">

                                <PasswordInput
                                    label="Current Password"
                                    value={password.currentPassword}
                                    onChange={(value) => {
                                        setPassword({
                                            ...password,
                                            currentPassword: value,
                                        });
                                        setPasswordMessage(null);
                                    }}
                                    visible={showPasswords.current}
                                    onToggle={() =>
                                        togglePasswordVisibility('current')
                                    }
                                    required
                                />

                                <PasswordInput
                                    label="New Password"
                                    value={password.newPassword}
                                    onChange={(value) => {
                                        setPassword({
                                            ...password,
                                            newPassword: value,
                                        });
                                        setPasswordMessage(null);
                                    }}
                                    visible={showPasswords.new}
                                    onToggle={() =>
                                        togglePasswordVisibility('new')
                                    }
                                    minLength={8}
                                    required
                                />

                                <PasswordInput
                                    label="Confirm New Password"
                                    value={password.confirmPassword}
                                    onChange={(value) => {
                                        setPassword({
                                            ...password,
                                            confirmPassword: value,
                                        });
                                        setPasswordMessage(null);
                                    }}
                                    visible={showPasswords.confirm}
                                    onToggle={() =>
                                        togglePasswordVisibility('confirm')
                                    }
                                    minLength={8}
                                    required
                                />

                            </div>

                            {/* Password Security Info */}
                            <div className="rounded-lg border border-blue-100 bg-blue-50 p-4">
                                <div className="flex items-start gap-3">
                                    <Lock
                                        size={18}
                                        className="mt-0.5 text-blue-600"
                                    />

                                    <div>
                                        <p className="text-sm font-medium text-blue-900">
                                            Password security
                                        </p>

                                        <p className="mt-1 text-xs leading-5 text-blue-700">
                                            Use at least 8 characters. A combination
                                            of uppercase letters, lowercase letters,
                                            numbers, and symbols is recommended.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Password Feedback */}
                            <FeedbackMessage message={passwordMessage} />

                            {/* Update Password Button */}
                            <SaveButton
                                label="Update Password"
                                loading={passwordLoading}
                                disabled={passwordLoading}
                            />
                        </form>
                    )}

                </section>
            </div>
        </div>
    );
};


// Password Input Component
const PasswordInput = ({
    label,
    value,
    onChange,
    visible,
    onToggle,
    required,
    minLength,
}) => (
    <div>
        <label className="mb-2 block text-sm font-medium text-slate-700">
            {label}
        </label>

        <div className="relative">
            <input
                type={visible ? 'text' : 'password'}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                required={required}
                minLength={minLength}
                autoComplete="off"
                className="w-full rounded-lg border border-slate-200 px-3 py-2.5 pr-11 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />

            <button
                type="button"
                onClick={onToggle}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label={visible ? 'Hide password' : 'Show password'}
            >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
        </div>
    </div>
);


// Feedback Message Component
const FeedbackMessage = ({ message }) => {
    if (!message) return null;

    const isSuccess = message.type === 'success';

    return (
        <div
            role="status"
            className={`flex items-start gap-2 rounded-lg p-3 text-sm ${
                isSuccess
                    ? 'border border-green-200 bg-green-50 text-green-700'
                    : 'border border-red-200 bg-red-50 text-red-700'
            }`}
        >
            {isSuccess ? (
                <CheckCircle size={17} className="mt-0.5 shrink-0" />
            ) : (
                <AlertCircle size={17} className="mt-0.5 shrink-0" />
            )}

            <span>{message.text}</span>
        </div>
    );
};


// Save Button Component
const SaveButton = ({
    label = 'Save Changes',
    loading = false,
    disabled = false,
}) => (
    <div className="border-t border-slate-100 pt-5">
        <button
            type="submit"
            disabled={disabled}
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
            <Save size={16} />
            {loading ? 'Please wait...' : label}
        </button>
    </div>
);

export default SettingsPage;
