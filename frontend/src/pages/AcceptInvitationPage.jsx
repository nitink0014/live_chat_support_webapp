
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import axios from 'axios';

import {
    MessageCircle,
    User,
    Lock,
    Eye,
    EyeOff,
    ArrowRight,
    Loader2,
    ShieldCheck,
    CheckCircle,
    AlertCircle,
} from 'lucide-react';

const API_URL =
    import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const AcceptInvitationPage = () => {
    const [searchParams] = useSearchParams();

    const invitationToken = searchParams.get('token');

    const [formData, setFormData] = useState({
        name: '',
        password: '',
        confirmPassword: '',
    });

    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);

    const handleChange = (e) => {
        const { name, value } = e.target;

        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }));

        if (error) setError('');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');

        const name = formData.name.trim();
        const { password, confirmPassword } = formData;

        if (!invitationToken) {
            setError('Invitation link is invalid or missing its token.');
            return;
        }

        if (name.length < 2 || name.length > 80) {
            setError('Name must be between 2 and 80 characters.');
            return;
        }

        if (password.length < 8) {
            setError('Password must contain at least 8 characters.');
            return;
        }

        if (password !== confirmPassword) {
            setError('Passwords do not match.');
            return;
        }

        try {
            setLoading(true);

            await axios.post(
                `${API_URL}/invitations/accept`,
                {
                    name,
                    password,
                    invitationToken,
                },
                {
                    withCredentials: true,
                }
            );

            setSuccess(true);

        } catch (err) {
            setError(
                err.response?.data?.message ||
                'Unable to accept invitation. Please try again.'
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-slate-50 flex">

            {/* Branding Section */}
            <div className="hidden lg:flex lg:w-1/2 bg-slate-950 relative overflow-hidden flex-col justify-between p-12 text-white">

                <div className="absolute -top-32 -left-32 w-96 h-96 bg-indigo-600/20 rounded-full blur-3xl" />

                <div className="absolute bottom-0 right-0 w-96 h-96 bg-blue-500/20 rounded-full blur-3xl" />

                <div className="relative z-10 flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-indigo-600 flex items-center justify-center">
                        <MessageCircle size={24} />
                    </div>

                    <span className="text-2xl font-bold tracking-tight">
                        Chat Support
                    </span>
                </div>

                <div className="relative z-10 max-w-lg">
                    <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/10 text-indigo-200 text-sm mb-6">
                        <ShieldCheck size={15} />
                        Team invitation
                    </span>

                    <h1 className="text-4xl xl:text-5xl font-bold leading-tight mb-6">
                        You're one step away from joining your team.
                        <span className="text-indigo-400">
                            {' '}Let's get started.
                        </span>
                    </h1>

                    <p className="text-slate-400 text-lg leading-relaxed">
                        Create your account to access your workspace,
                        collaborate with your team, and manage customer
                        conversations.
                    </p>
                </div>

                <div className="relative z-10 text-sm text-slate-500">
                    © {new Date().getFullYear()} Chat Support. All rights reserved.
                </div>
            </div>

            {/* Registration Section */}
            <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-10">

                <div className="w-full max-w-md">

                    {/* Mobile Logo */}
                    <div className="flex lg:hidden items-center justify-center gap-3 mb-10">
                        <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
                            <MessageCircle size={22} />
                        </div>

                        <span className="text-xl font-bold text-slate-900">
                            Chat Support
                        </span>
                    </div>

                    {success ? (
                        <div className="text-center">

                            <div className="w-16 h-16 rounded-2xl bg-green-100 text-green-600 flex items-center justify-center mx-auto mb-6">
                                <CheckCircle size={34} />
                            </div>

                            <h2 className="text-3xl font-bold text-slate-900 mb-3">
                                Account created!
                            </h2>

                            <p className="text-slate-500 leading-relaxed mb-8">
                                Your invitation has been accepted and your
                                account has been created successfully.
                                You can now log in to access your workspace.
                            </p>

                            <Link
                                to="/login"
                                className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition shadow-lg shadow-indigo-600/20"
                            >
                                Continue to Login
                                <ArrowRight size={18} />
                            </Link>

                        </div>
                    ) : (
                        <>
                            <div className="mb-8">
                                <h2 className="text-3xl font-bold text-slate-900 mb-2">
                                    Accept Invitation
                                </h2>

                                <p className="text-slate-500">
                                    Create your account to join your team.
                                </p>
                            </div>

                            {/* Invalid Token */}
                            {!invitationToken && (
                                <div className="mb-5 p-4 rounded-xl bg-red-50 border border-red-100 text-red-600 text-sm flex items-start gap-3">
                                    <AlertCircle size={19} className="shrink-0 mt-0.5" />

                                    <div>
                                        <p className="font-semibold mb-1">
                                            Invalid invitation link
                                        </p>

                                        <p>
                                            The invitation token is missing.
                                            Please open the complete invitation
                                            link from your email.
                                        </p>
                                    </div>
                                </div>
                            )}

                            {/* Error Message */}
                            {error && (
                                <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-100 text-red-600 text-sm">
                                    {error}
                                </div>
                            )}

                            <form
                                onSubmit={handleSubmit}
                                className="space-y-5"
                            >

                                {/* Name */}
                                <div>
                                    <label
                                        htmlFor="name"
                                        className="block text-sm font-medium text-slate-700 mb-2"
                                    >
                                        Full name
                                    </label>

                                    <div className="relative">
                                        <User
                                            size={18}
                                            className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                        />

                                        <input
                                            id="name"
                                            type="text"
                                            name="name"
                                            value={formData.name}
                                            onChange={handleChange}
                                            placeholder="Enter your full name"
                                            autoComplete="name"
                                            minLength={2}
                                            maxLength={80}
                                            required
                                            className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                                        />
                                    </div>
                                </div>

                                {/* Password */}
                                <div>
                                    <label
                                        htmlFor="password"
                                        className="block text-sm font-medium text-slate-700 mb-2"
                                    >
                                        Create password
                                    </label>

                                    <div className="relative">
                                        <Lock
                                            size={18}
                                            className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                        />

                                        <input
                                            id="password"
                                            type={showPassword ? 'text' : 'password'}
                                            name="password"
                                            value={formData.password}
                                            onChange={handleChange}
                                            placeholder="Minimum 8 characters"
                                            autoComplete="new-password"
                                            minLength={8}
                                            required
                                            className="w-full pl-11 pr-12 py-3 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                                        />

                                        <button
                                            type="button"
                                            onClick={() => setShowPassword((prev) => !prev)}
                                            className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                                        >
                                            {showPassword ? (
                                                <EyeOff size={18} />
                                            ) : (
                                                <Eye size={18} />
                                            )}
                                        </button>
                                    </div>
                                </div>

                                {/* Confirm Password */}
                                <div>
                                    <label
                                        htmlFor="confirmPassword"
                                        className="block text-sm font-medium text-slate-700 mb-2"
                                    >
                                        Confirm password
                                    </label>

                                    <div className="relative">
                                        <Lock
                                            size={18}
                                            className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                        />

                                        <input
                                            id="confirmPassword"
                                            type={showConfirmPassword ? 'text' : 'password'}
                                            name="confirmPassword"
                                            value={formData.confirmPassword}
                                            onChange={handleChange}
                                            placeholder="Confirm your password"
                                            autoComplete="new-password"
                                            required
                                            className="w-full pl-11 pr-12 py-3 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                                        />

                                        <button
                                            type="button"
                                            onClick={() => setShowConfirmPassword((prev) => !prev)}
                                            className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                                            aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                                        >
                                            {showConfirmPassword ? (
                                                <EyeOff size={18} />
                                            ) : (
                                                <Eye size={18} />
                                            )}
                                        </button>
                                    </div>
                                </div>

                                {/* Submit */}
                                <button
                                    type="submit"
                                    disabled={loading || !invitationToken}
                                    className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition shadow-lg shadow-indigo-600/20 disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                    {loading ? (
                                        <>
                                            <Loader2 size={19} className="animate-spin" />
                                            Creating account...
                                        </>
                                    ) : (
                                        <>
                                            Accept Invitation
                                            <ArrowRight size={18} />
                                        </>
                                    )}
                                </button>
                            </form>

                            <p className="mt-8 text-center text-sm text-slate-500">
                                Already have an account?{' '}
                                <Link
                                    to="/login"
                                    className="font-semibold text-indigo-600 hover:text-indigo-700"
                                >
                                    Sign in
                                </Link>
                            </p>

                            <p className="mt-8 text-center text-xs text-slate-400">
                                Secure account creation protected by encrypted authentication.
                            </p>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

export default AcceptInvitationPage;
