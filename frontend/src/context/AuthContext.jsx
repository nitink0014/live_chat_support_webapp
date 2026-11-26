
import {
    createContext,
    useContext,
    useEffect,
    useState,
} from 'react';

import api from '../services/api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [authLoading, setAuthLoading] = useState(true);

    const refreshUser = async () => {
        try {
            const response = await api.get('/auth/me');

            if (response.data.success) {
                setUser(response.data.user);
                return response.data.user;
            }

            setUser(null);
            return null;
        } catch {
            setUser(null);
            return null;
        }
    };

    useEffect(() => {
        const initializeAuth = async () => {
            await refreshUser();
            setAuthLoading(false);
        };

        initializeAuth();
    }, []);

    const login = async (credentials) => {
        const response = await api.post('/auth/login', credentials);

        if (!response.data.success) {
            throw new Error(response.data.message || 'Login failed.');
        }

        setUser(response.data.user);

        return response.data.user;
    };

    const logout = async () => {
        try {
            await api.post('/auth/logout');
        } finally {
            setUser(null);
        }
    };

    const refreshCurrentUser = async () => {
        return refreshUser();
    };

    return (
        <AuthContext.Provider
            value={{
                user,
                authLoading,
                isAuthenticated: Boolean(user),
                mustChangePassword: user?.mustChangePassword === true,
                login,
                logout,
                refreshUser: refreshCurrentUser,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error('useAuth must be used inside AuthProvider.');
    }

    return context;
};
