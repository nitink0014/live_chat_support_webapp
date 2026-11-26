
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Lock, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';

import { useAuth } from '../context/AuthContext';
import api from '../services/api';

const ChangePasswordPage = () => {
    const {
        user,
        isAuthenticated,
        authLoading,
        mustChangePassword,
        refreshUser,
        logout,
    } = useAuth();

    const navigate = useNavigate();

    const [formData, setFormData] = useState({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
    });

    const [showPasswords, setShowPasswords] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    if (authLoading) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-slate-50">
                <Loader2 className="animate-spin text-indigo-600" size={32} />
            </div>
        );
    }

    if (!isAuthenticated) {
        return <Navigate to="/login" replace />;
    }

    if (!mustChangePassword) {
        return <Navigate to="/dashboard" replace />;
    }

    const handleChange = (e) => {
        const { name, value } = e.target;

        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }));

        setError('');
        setSuccess('');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        setError('');
        setSuccess('');

        const {
            currentPassword,
            newPassword,
            confirmPassword,
        } = formData;

        if (!currentPassword || !newPassword || !confirmPassword) {
            setError('Please fill in all password fields.');
            return;
        }

        if (newPassword.length < 8) {
            setError('Your new password must contain at least 8 characters.');
            return;
        }

        if (newPassword !== confirmPassword) {
            setError('New password and confirmation do not match.');
            return;
        }

        if (currentPassword === newPassword) {
            setError('Your new password must be different from your temporary password.');
            return;
        }

        try {
            setLoading(true);

            const response = await api.patch('/auth/change-password', {
                currentPassword,
                newPassword,
                confirmPassword,
            });

            if (!response.data.success) {
                throw new Error(
                    response.data.message || 'Unable to change password.'
                );
            }

            // Refresh authentication state from the backend.
            const updatedUser = await refreshUser();

            if (!updatedUser || updatedUser.mustChangePassword) {
                throw new Error(
                    'Password was changed, but your session could not be refreshed. Please log in again.'
                );
            }

            setSuccess('Password changed successfully. Redirecting...');

            setTimeout(() => {
                navigate('/dashboard', { replace: true });
            }, 800);

        } catch (err) {
            setError(
                err.response?.data?.message ||
                err.message ||
                'Unable to change password. Please try again.'
            );
        } finally {
            setLoading(false);
        }
    };

    const handleLogout = async () => {
        try {
            await logout();
            navigate('/login', { replace: true });
        } catch {
            setError('Unable to log out. Please try again.');
        }
    };

    return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-5">

            <div className="w-full max-w-md">

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-7 sm:p-9">

                    <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-6">
                        <ShieldCheck size={28} />
                    </div>

                    <h1 className="text-2xl font-bold text-slate-900">
                        Change your password
                    </h1>

                    <p className="mt-2 text-sm text-slate-500 leading-relaxed">
                        Welcome, {user?.name || 'Agent'}.
                        For security, you must replace your temporary
                        password before accessing your workspace.
                    </p>

                    {error && (
                        <div className="mt-5 p-3 rounded-xl bg-red-50 border border-red-100 text-red-600 text-sm">
                            {error}
                        </div>
                    )}

                    {success && (
                        <div className="mt-5 p-3 rounded-xl bg-green-50 border border-green-100 text-green-700 text-sm">
                            {success}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="mt-7 space-y-5">

                        <div>
                            <label
                                htmlFor="currentPassword"
                                className="block text-sm font-medium text-slate-700 mb-2"
                            >
                                Temporary / Current Password
                            </label>

                            <div className="relative">
                                <Lock
                                    size={18}
                                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                                />

                                <input
                                    id="currentPassword"
                                    type={showPasswords ? 'text' : 'password'}
                                    name="currentPassword"
                                    value={formData.currentPassword}
                                    onChange={handleChange}
                                    autoComplete="current-password"
                                    placeholder="Enter your current password"
                                    required
                                    className="w-full pl-10 pr-12 py-3 rounded-xl border border-slate-200 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                                />
                            </div>
                        </div>

                        <div>
                            <label
                                htmlFor="newPassword"
                                className="block text-sm font-medium text-slate-700 mb-2"
                            >
                                New Password
                            </label>

                            <div className="relative">
                                <Lock
                                    size={18}
                                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                                />

                                <input
                                    id="newPassword"
                                    type={showPasswords ? 'text' : 'password'}
                                    name="newPassword"
                                    value={formData.newPassword}
                                    onChange={handleChange}
                                    autoComplete="new-password"
                                    placeholder="Enter a new password"
                                    minLength={8}
                                    required
                                    className="w-full pl-10 pr-12 py-3 rounded-xl border border-slate-200 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                                />
                            </div>
                        </div>

                        <div>
                            <label
                                htmlFor="confirmPassword"
                                className="block text-sm font-medium text-slate-700 mb-2"
                            >
                                Confirm New Password
                            </label>

                            <div className="relative">
                                <Lock
                                    size={18}
                                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                                />

                                <input
                                    id="confirmPassword"
                                    type={showPasswords ? 'text' : 'password'}
                                    name="confirmPassword"
                                    value={formData.confirmPassword}
                                    onChange={handleChange}
                                    autoComplete="new-password"
                                    placeholder="Confirm your new password"
                                    minLength={8}
                                    required
                                    className="w-full pl-10 pr-12 py-3 rounded-xl border border-slate-200 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                                />
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => setShowPasswords((prev) => !prev)}
                            className="flex items-center gap-2 text-sm text-slate-500 hover:text-indigo-600"
                        >
                            {showPasswords ? (
                                <EyeOff size={16} />
                            ) : (
                                <Eye size={16} />
                            )}

                            {showPasswords ? 'Hide passwords' : 'Show passwords'}
                        </button>

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {loading ? (
                                <>
                                    <Loader2 size={18} className="animate-spin" />
                                    Updating password...
                                </>
                            ) : (
                                'Update Password'
                            )}
                        </button>

                    </form>

                    <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full mt-5 text-sm text-slate-500 hover:text-slate-800"
                    >
                        Log out
                    </button>

                </div>

                <p className="mt-5 text-center text-xs text-slate-400">
                    Your account is protected. Choose a password you have
                    not used elsewhere.
                </p>

            </div>
        </div>
    );
};

export default ChangePasswordPage;
