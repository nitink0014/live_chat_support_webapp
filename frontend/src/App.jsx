
import {
    BrowserRouter,
    Routes,
    Route,
    Navigate,
} from 'react-router-dom';

import { AuthProvider } from './context/AuthContext';
import { PropertyProvider } from './context/PropertyContext';

import ProtectedRoute from './routes/ProtectedRoute';

import LoginPage from './pages/LoginPage';
import ChangePasswordPage from './pages/ChangePasswordPage';
import CreateAdminPage from './pages/CreateAdminPage';

import DashboardLayout from './layouts/DashboardLayout';

import DashboardPage from './pages/dashboard/DashboardPage';
import InboxPage from './pages/inbox/InboxPage';
import VisitorsPage from './pages/visitors/VisitorsPage';
import ContactsPage from './pages/contacts/ContactsPage';
import TicketsPage from './pages/tickets/TicketsPage';
import AgentsPage from './pages/agents/AgentsPage';
import PropertiesPage from './pages/properties/PropertiesPage';
import AnalyticsPage from './pages/analytics/AnalyticsPage';
import SettingsPage from './pages/settings/SettingsPage';

import SocketTestPage from './pages/SocketTestPage';
import VisitorSocketTestPage from './pages/VisitorSocketTestPage';

import WidgetPreviewPage from './pages/WidgetPreviewPage';

function App() {
    return (
        <BrowserRouter>
            <AuthProvider>
                <PropertyProvider>
                    <Routes>

                        {/* Default Route */}
                        <Route
                            path="/"
                            element={
                                <Navigate
                                    to="/dashboard"
                                    replace
                                />
                            }
                        />

                        {/* Public Authentication Routes */}
                        <Route
                            path="/login"
                            element={<LoginPage />}
                        />

                        <Route
                            path="/change-password"
                            element={<ChangePasswordPage />}
                        />

                        <Route
                            path="/create-admin"
                            element={<CreateAdminPage />}
                        />

                        {/* Public Widget Preview */}
                        <Route
                            path="/widget-preview/:publicKey"
                            element={<WidgetPreviewPage />}
                        />

                        {/* Protected Dashboard Routes */}
                        <Route element={<ProtectedRoute />}>

                            <Route element={<DashboardLayout />}>

                                <Route
                                    path="/dashboard"
                                    element={<DashboardPage />}
                                />

                                <Route
                                    path="/inbox"
                                    element={<InboxPage />}
                                />

                                <Route
                                    path="/visitors"
                                    element={<VisitorsPage />}
                                />

                                <Route
                                    path="/contacts"
                                    element={<ContactsPage />}
                                />

                                <Route
                                    path="/tickets"
                                    element={<TicketsPage />}
                                />

                                <Route
                                    path="/agents"
                                    element={<AgentsPage />}
                                />

                                <Route
                                    path="/properties"
                                    element={<PropertiesPage />}
                                />

                                <Route
                                    path="/analytics"
                                    element={<AnalyticsPage />}
                                />

                                <Route
                                    path="/settings"
                                    element={<SettingsPage />}
                                />

                            </Route>

                            {/* Development Socket Testing */}
                            <Route
                                path="/dev/socket-test"
                                element={<SocketTestPage />}
                            />

                            <Route
                                path="/dev/visitor-socket-test"
                                element={<VisitorSocketTestPage />}
                            />

                        </Route>

                        {/* Unknown Routes */}
                        <Route
                            path="*"
                            element={
                                <Navigate
                                    to="/dashboard"
                                    replace
                                />
                            }
                        />

                    </Routes>
                </PropertyProvider>
            </AuthProvider>
        </BrowserRouter>
    );
}

export default App;
