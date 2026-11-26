
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import {
    MessageCircle,
    User,
    Mail,
    Lock,
    Building2,
    Globe,
    ArrowRight,
    Loader2,
} from 'lucide-react';

import api from '../services/api';

const CreateAdminPage = () => {
    const navigate = useNavigate();

    const [formData, setFormData] = useState({
        name: '',
        email: '',
        password: '',
        confirmPassword: '',
        organizationName: '',
        propertyName: '',
        websiteUrl: '',
    });

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    const handleChange = (e) => {
        const { name, value } = e.target;

        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }));

        setError('');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        setError('');
        setSuccess('');

        const {
            name,
            email,
            password,
            confirmPassword,
            organizationName,
            propertyName,
            websiteUrl,
        } = formData;

        if (
            !name.trim() ||
            !email.trim() ||
            !password ||
            !confirmPassword ||
            !organizationName.trim() ||
            !propertyName.trim() ||
            !websiteUrl.trim()
        ) {
            setError('Please fill in all fields.');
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

            const response = await api.post('/auth/register', {
                name: name.trim(),
                email: email.trim().toLowerCase(),
                password,
                organizationName: organizationName.trim(),
                propertyName: propertyName.trim(),
                websiteUrl: websiteUrl.trim(),
            });

            if (!response.data.success) {
                throw new Error(
                    response.data.message || 'Registration failed.'
                );
            }

            setSuccess(
                'Admin account created successfully! Redirecting to login...'
            );

            setTimeout(() => {
                navigate('/login', {
                    replace: true,
                    state: {
                        registered: true,
                        email: email.trim().toLowerCase(),
                    },
                });
            }, 1200);

        } catch (err) {
            setError(
                err.response?.data?.message ||
                err.message ||
                'Unable to create admin account.'
            );
        } finally {
            setLoading(false);
        }
    };

    const inputClass =
        'w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10';

    const labelClass =
        'block text-sm font-medium text-slate-700 mb-2';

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
                    <h1 className="text-4xl xl:text-5xl font-bold leading-tight mb-6">
                        Start managing your customer conversations.
                        <span className="text-indigo-400">
                            {' '}All in one place.
                        </span>
                    </h1>

                    <p className="text-slate-400 text-lg leading-relaxed">
                        Create your administrator account and set up your
                        organization and website workspace.
                    </p>
                </div>

                <div className="relative z-10 text-sm text-slate-500">
                    © {new Date().getFullYear()} Chat Support. All rights reserved.
                </div>
            </div>

            {/* Registration Section */}
            <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-10">

                <div className="w-full max-w-lg">

                    {/* Mobile Logo */}
                    <div className="flex lg:hidden items-center justify-center gap-3 mb-8">
                        <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
                            <MessageCircle size={22} />
                        </div>

                        <span className="text-xl font-bold text-slate-900">
                            Chat Support
                        </span>
                    </div>

                    <div className="mb-7">
                        <h2 className="text-3xl font-bold text-slate-900 mb-2">
                            Create Admin Account
                        </h2>

                        <p className="text-slate-500">
                            Enter your details to create your organization workspace.
                        </p>
                    </div>

                    {error && (
                        <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-100 text-red-600 text-sm">
                            {error}
                        </div>
                    )}

                    {success && (
                        <div className="mb-5 p-3.5 rounded-xl bg-green-50 border border-green-100 text-green-700 text-sm">
                            {success}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4">

                        {/* Admin Name */}
                        <div>
                            <label className={labelClass}>
                                Admin Name
                            </label>

                            <div className="relative">
                                <User
                                    size={18}
                                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                />

                                <input
                                    type="text"
                                    name="name"
                                    value={formData.name}
                                    onChange={handleChange}
                                    placeholder="Enter your name"
                                    className={`${inputClass} pl-11`}
                                    minLength={2}
                                    maxLength={80}
                                    autoComplete="name"
                                    required
                                />
                            </div>
                        </div>

                        {/* Email */}
                        <div>
                            <label className={labelClass}>
                                Email Address
                            </label>

                            <div className="relative">
                                <Mail
                                    size={18}
                                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                />

                                <input
                                    type="email"
                                    name="email"
                                    value={formData.email}
                                    onChange={handleChange}
                                    placeholder="admin@example.com"
                                    className={`${inputClass} pl-11`}
                                    autoComplete="email"
                                    required
                                />
                            </div>
                        </div>

                        {/* Password */}
                        <div>
                            <label className={labelClass}>
                                Password
                            </label>

                            <div className="relative">
                                <Lock
                                    size={18}
                                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                />

                                <input
                                    type="password"
                                    name="password"
                                    value={formData.password}
                                    onChange={handleChange}
                                    placeholder="Minimum 8 characters"
                                    className={`${inputClass} pl-11`}
                                    autoComplete="new-password"
                                    minLength={8}
                                    required
                                />
                            </div>
                        </div>

                        {/* Confirm Password */}
                        <div>
                            <label className={labelClass}>
                                Confirm Password
                            </label>

                            <div className="relative">
                                <Lock
                                    size={18}
                                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                />

                                <input
                                    type="password"
                                    name="confirmPassword"
                                    value={formData.confirmPassword}
                                    onChange={handleChange}
                                    placeholder="Confirm your password"
                                    className={`${inputClass} pl-11`}
                                    autoComplete="new-password"
                                    required
                                />
                            </div>
                        </div>

                        {/* Organization Details */}
                        <div className="border-t border-slate-200 pt-5">
                            <h3 className="font-semibold text-slate-900 mb-4">
                                Organization Details
                            </h3>

                            <div className="mb-4">
                                <label className={labelClass}>
                                    Organization Name
                                </label>

                                <div className="relative">
                                    <Building2
                                        size={18}
                                        className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                    />

                                    <input
                                        type="text"
                                        name="organizationName"
                                        value={formData.organizationName}
                                        onChange={handleChange}
                                        placeholder="Enter organization name"
                                        className={`${inputClass} pl-11`}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="mb-4">
                                <label className={labelClass}>
                                    Website / Property Name
                                </label>

                                <div className="relative">
                                    <Building2
                                        size={18}
                                        className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                    />

                                    <input
                                        type="text"
                                        name="propertyName"
                                        value={formData.propertyName}
                                        onChange={handleChange}
                                        placeholder="My Website"
                                        className={`${inputClass} pl-11`}
                                        required
                                    />
                                </div>
                            </div>

                            <div>
                                <label className={labelClass}>
                                    Website URL
                                </label>

                                <div className="relative">
                                    <Globe
                                        size={18}
                                        className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                    />

                                    <input
                                        type="url"
                                        name="websiteUrl"
                                        value={formData.websiteUrl}
                                        onChange={handleChange}
                                        placeholder="https://example.com"
                                        className={`${inputClass} pl-11`}
                                        required
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Submit */}
                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {loading ? (
                                <>
                                    <Loader2 size={19} className="animate-spin" />
                                    Creating Account...
                                </>
                            ) : (
                                <>
                                    Create Admin Account
                                    <ArrowRight size={18} />
                                </>
                            )}
                        </button>
                    </form>

                    <p className="mt-7 text-center text-sm text-slate-500">
                        Already have an account?{' '}
                        <Link
                            to="/login"
                            className="font-semibold text-indigo-600 hover:text-indigo-700"
                        >
                            Sign in
                        </Link>
                    </p>
                </div>
            </div>
        </div>
    );
};

export default CreateAdminPage;
