
import {
    BrowserRouter,
    Routes,
    Route,
    Navigate
} from "react-router-dom";

// ==========================================
// THERAPIST PAGES
// ==========================================

import Register from "./pages/Register";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import EditProfile from "./pages/EditProfile";
import PublicProfile from "./pages/PublicProfile";
import Enquiries from "./pages/Enquiries";
import Clients from "./pages/Clients";
import ClientProfile from "./pages/ClientProfile";
import ClientIntake from "./pages/ClientIntake";
import Appointments from "./pages/Appointments";
import Packages from "./pages/Packages";
import TherapistPaymentHistory from "./pages/TherapistPaymentHistory";
import TherapistFinancialAnalytics from "./pages/TherapistFinancialAnalytics";
import TherapistInvoices from "./pages/TherapistInvoices";

// ==========================================
// CLIENT PAGES
// ==========================================

import ClientInvitation from "./pages/ClientInvitation";
import ClientRegister from "./pages/ClientRegister";
import ClientLogin from "./pages/ClientLogin";
import ClientDashboard from "./pages/ClientDashboard";
import ClientAppointments from "./pages/ClientAppointments";
import ClientIntakeView from "./pages/ClientIntakeView";
import ClientConsent from "./pages/ClientConsent";
import TherapistClientConsent from "./pages/TherapistClientConsent";
import ClientPackages from "./pages/ClientPackages";

// ==========================================
// THERAPIST PROTECTED ROUTE
// ==========================================

function ProtectedRoute({ children }) {
    const token = localStorage.getItem("unfazedToken");

    return token
        ? children
        : <Navigate to="/login" replace />;
}

// ==========================================
// CLIENT PROTECTED ROUTE
// ==========================================

function ClientProtectedRoute({ children }) {
    const token = localStorage.getItem("unfazedClientToken");

    return token
        ? children
        : <Navigate to="/client-login" replace />;
}

// ==========================================
// HOME REDIRECT
// ==========================================

function HomeRedirect() {
    const token = localStorage.getItem("unfazedToken");

    return token
        ? <Navigate to="/dashboard" replace />
        : <Navigate to="/login" replace />;
}

// ==========================================
// MAIN APP
// ==========================================

function App() {
    return (
        <BrowserRouter>
            <Routes>

                {/* HOME */}
                <Route
                    path="/"
                    element={<HomeRedirect />}
                />

                {/* THERAPIST AUTHENTICATION */}
                <Route
                    path="/register"
                    element={<Register />}
                />

                <Route
                    path="/login"
                    element={<Login />}
                />

                {/* CLIENT AUTHENTICATION */}
                <Route
                    path="/client-invitation/:token"
                    element={<ClientInvitation />}
                />

                <Route
                    path="/client-register/:token"
                    element={<ClientRegister />}
                />

                <Route
                    path="/client-login"
                    element={<ClientLogin />}
                />

                {/* CLIENT DASHBOARD */}
                <Route
                    path="/client-dashboard"
                    element={
                        <ClientProtectedRoute>
                            <ClientDashboard />
                        </ClientProtectedRoute>
                    }
                />

                {/* CLIENT APPOINTMENTS */}
                <Route
                    path="/client-appointments"
                    element={
                        <ClientProtectedRoute>
                            <ClientAppointments />
                        </ClientProtectedRoute>
                    }
                />

                {/* CLIENT INTAKE */}
                <Route
                    path="/client-intake"
                    element={
                        <ClientProtectedRoute>
                            <ClientIntakeView />
                        </ClientProtectedRoute>
                    }
                />

                {/* CLIENT CONSENT */}
                <Route
                    path="/client-consent"
                    element={
                        <ClientProtectedRoute>
                            <ClientConsent />
                        </ClientProtectedRoute>
                    }
                />

                {/* CLIENT PACKAGES */}
                <Route
                    path="/client-packages"
                    element={
                        <ClientProtectedRoute>
                            <ClientPackages />
                        </ClientProtectedRoute>
                    }
                />

                {/* THERAPIST DASHBOARD */}
                <Route
                    path="/dashboard"
                    element={
                        <ProtectedRoute>
                            <Dashboard />
                        </ProtectedRoute>
                    }
                />

                {/* THERAPIST PROFILE */}
                <Route
                    path="/edit-profile"
                    element={
                        <ProtectedRoute>
                            <EditProfile />
                        </ProtectedRoute>
                    }
                />

                {/* THERAPIST PACKAGES */}
                <Route
                    path="/packages"
                    element={
                        <ProtectedRoute>
                            <Packages />
                        </ProtectedRoute>
                    }
                />

                {/* THERAPIST PAYMENT HISTORY */}
                <Route
                    path="/payment-history"
                    element={
                        <ProtectedRoute>
                            <TherapistPaymentHistory />
                        </ProtectedRoute>
                    }
                />

                {/* THERAPIST FINANCIAL ANALYTICS */}
                <Route
                    path="/financial-analytics"
                    element={
                        <ProtectedRoute>
                            <TherapistFinancialAnalytics />
                        </ProtectedRoute>
                    }
                />

                {/* THERAPIST INVOICES */}
                <Route
                    path="/invoices"
                    element={
                        <ProtectedRoute>
                            <TherapistInvoices />
                        </ProtectedRoute>
                    }
                />

                {/* CLIENT MANAGEMENT */}
                <Route
                    path="/clients"
                    element={
                        <ProtectedRoute>
                            <Clients />
                        </ProtectedRoute>
                    }
                />

                {/* CLIENT PROFILE */}
                <Route
                    path="/clients/:id"
                    element={
                        <ProtectedRoute>
                            <ClientProfile />
                        </ProtectedRoute>
                    }
                />

                {/* THERAPIST CLIENT CONSENT */}
                <Route
                    path="/clients/:id/consent"
                    element={
                        <ProtectedRoute>
                            <TherapistClientConsent />
                        </ProtectedRoute>
                    }
                />

                {/* CLIENT INTAKE MANAGEMENT */}
                <Route
                    path="/clients/:id/intake"
                    element={
                        <ProtectedRoute>
                            <ClientIntake />
                        </ProtectedRoute>
                    }
                />

                {/* THERAPIST APPOINTMENTS */}
                <Route
                    path="/appointments"
                    element={
                        <ProtectedRoute>
                            <Appointments />
                        </ProtectedRoute>
                    }
                />

                {/* THERAPIST ENQUIRIES */}
                <Route
                    path="/enquiries"
                    element={
                        <ProtectedRoute>
                            <Enquiries />
                        </ProtectedRoute>
                    }
                />

                {/* PUBLIC THERAPIST PROFILE */}
                <Route
                    path="/:slug"
                    element={<PublicProfile />}
                />

                {/* INVALID ROUTES */}
                <Route
                    path="*"
                    element={<HomeRedirect />}
                />

            </Routes>
        </BrowserRouter>
    );
}

export default App;
