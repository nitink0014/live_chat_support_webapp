
import { useState } from 'react';

import {
    Link,
    Navigate,
    useLocation,
    useNavigate,
} from 'react-router-dom';

import {
    MessageCircle,
    Mail,
    Lock,
    Eye,
    EyeOff,
    ArrowRight,
    Loader2,
    ShieldCheck,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext';

const LoginPage = () => {
    const {
        login,
        isAuthenticated,
        mustChangePassword,
    } = useAuth();

    const location = useLocation();
    const navigate = useNavigate();

    const registeredEmail = location.state?.registered
        ? location.state.email || ''
        : '';

    const [formData, setFormData] = useState({
        email: registeredEmail,
        password: '',
    });

    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    // Redirect already authenticated users.
    if (isAuthenticated) {
        return (
            <Navigate
                to={
                    mustChangePassword
                        ? '/change-password'
                        : '/dashboard'
                }
                replace
            />
        );
    }

    const handleChange = (e) => {
        const { name, value } = e.target;

        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }));

        if (error) {
            setError('');
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        setError('');

        const email = formData.email.trim().toLowerCase();
        const password = formData.password;

        if (!email || !password) {
            setError('Please enter your email and password.');
            return;
        }

        try {
            setLoading(true);

            const loggedInUser = await login({
                email,
                password,
            });

            // Force first-time agents to change their password.
            if (loggedInUser.mustChangePassword) {
                navigate('/change-password', {
                    replace: true,
                });

                return;
            }

            const redirectTo =
                location.state?.from?.pathname || '/dashboard';

            navigate(redirectTo, { replace: true });

        } catch (err) {
            setError(
                err.response?.data?.message ||
                err.message ||
                'Unable to login. Please try again.'
            );

        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-slate-50 flex">

            {/* Left Branding Section */}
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
                        Customer communication platform
                    </span>

                    <h1 className="text-4xl xl:text-5xl font-bold leading-tight mb-6">
                        Connect with your customers.

                        <span className="text-indigo-400">
                            {' '}Build better relationships.
                        </span>
                    </h1>

                    <p className="text-slate-400 text-lg leading-relaxed">
                        Manage conversations, support teams, visitors,
                        and customer interactions from one simple workspace.
                    </p>
                </div>

                <div className="relative z-10 text-sm text-slate-500">
                    © {new Date().getFullYear()} Chat Support.
                    All rights reserved.
                </div>
            </div>

            {/* Login Section */}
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

                    <div className="mb-8">
                        <h2 className="text-3xl font-bold text-slate-900 mb-2">
                            Welcome back
                        </h2>

                        <p className="text-slate-500">
                            Enter your credentials to access your workspace.
                        </p>
                    </div>

                    {/* Registration Success */}
                    {location.state?.registered && (
                        <div className="mb-5 p-3.5 rounded-xl bg-green-50 border border-green-100 text-green-700 text-sm">
                            Your admin account has been created successfully.
                            Please log in.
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

                        {/* Email */}
                        <div>
                            <label
                                htmlFor="email"
                                className="block text-sm font-medium text-slate-700 mb-2"
                            >
                                Email address
                            </label>

                            <div className="relative">
                                <Mail
                                    size={18}
                                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                />

                                <input
                                    id="email"
                                    type="email"
                                    name="email"
                                    value={formData.email}
                                    onChange={handleChange}
                                    placeholder="you@example.com"
                                    autoComplete="email"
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
                                Password
                            </label>

                            <div className="relative">
                                <Lock
                                    size={18}
                                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                />

                                <input
                                    id="password"
                                    type={
                                        showPassword
                                            ? 'text'
                                            : 'password'
                                    }
                                    name="password"
                                    value={formData.password}
                                    onChange={handleChange}
                                    placeholder="Enter your password"
                                    autoComplete="current-password"
                                    required
                                    className="w-full pl-11 pr-12 py-3 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                                />

                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowPassword((prev) => !prev)
                                    }
                                    className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                                    aria-label={
                                        showPassword
                                            ? 'Hide password'
                                            : 'Show password'
                                    }
                                >
                                    {showPassword ? (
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
                            disabled={loading}
                            className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition shadow-lg shadow-indigo-600/20 disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {loading ? (
                                <>
                                    <Loader2
                                        size={19}
                                        className="animate-spin"
                                    />
                                    Signing in...
                                </>
                            ) : (
                                <>
                                    Sign in
                                    <ArrowRight size={18} />
                                </>
                            )}
                        </button>

                    </form>

                    <p className="mt-8 text-center text-sm text-slate-500">
                        Don't have an account?{' '}

                        <Link
                            to="/create-admin"
                            className="font-semibold text-indigo-600 hover:text-indigo-700"
                        >
                            Create an account
                        </Link>
                    </p>

                    <p className="mt-8 text-center text-xs text-slate-400">
                        Secure login protected by encrypted authentication.
                    </p>

                </div>
            </div>
        </div>
    );
};

export default LoginPage;
