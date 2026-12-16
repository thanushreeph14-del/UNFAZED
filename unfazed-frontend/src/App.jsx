
import {
    BrowserRouter,
    Routes,
    Route,
    Navigate,
    useLocation
} from "react-router-dom";
import { lazy, Suspense, useEffect } from "react";
import { AuthProvider } from "./context/AuthContext.jsx";
import { useAuth } from "./context/useAuth";
import {
    DEFAULT_DOCUMENT_TITLE,
    formatUserDocumentTitle
} from "./hooks/useDocumentTitle";
import {
    AUTH_ROUTES,
    resolveHomeRoute,
    resolveProtectedRoute
} from "./routing/authRoutePolicy";

const Register = lazy(() => import("./pages/Register"));
const Login = lazy(() => import("./pages/Login"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const EditProfile = lazy(() => import("./pages/EditProfile"));
const PublicProfile = lazy(() => import("./pages/PublicProfile"));
const FindTherapist = lazy(() => import("./pages/FindTherapist"));
const Enquiries = lazy(() => import("./pages/Enquiries"));
const Clients = lazy(() => import("./pages/Clients"));
const ClientProfile = lazy(() => import("./pages/ClientProfile"));
const ClientIntake = lazy(() => import("./pages/ClientIntake"));
const Appointments = lazy(() => import("./pages/Appointments"));
const Packages = lazy(() => import("./pages/Packages"));
const TherapistPaymentHistory = lazy(() => import("./pages/TherapistPaymentHistory"));
const TherapistFinancialAnalytics = lazy(() => import("./pages/TherapistFinancialAnalytics"));
const TherapistInvoices = lazy(() => import("./pages/TherapistInvoices"));
const TherapistNotes = lazy(() => import("./pages/TherapistNotes"));
const Subscription = lazy(() => import("./pages/Subscription"));
const ClientInvitation = lazy(() => import("./pages/ClientInvitation"));
const ClientRegister = lazy(() => import("./pages/ClientRegister"));
const ClientLogin = lazy(() => import("./pages/ClientLogin"));
const PortalSelection = lazy(() => import("./pages/PortalSelection"));
const ClientForgotPassword = lazy(() =>
    import("./pages/PasswordRecoveryPages").then((module) => ({
        default: module.ClientForgotPassword
    }))
);
const ClientResetPassword = lazy(() =>
    import("./pages/PasswordRecoveryPages").then((module) => ({
        default: module.ClientResetPassword
    }))
);
const TherapistForgotPassword = lazy(() =>
    import("./pages/PasswordRecoveryPages").then((module) => ({
        default: module.TherapistForgotPassword
    }))
);
const TherapistResetPassword = lazy(() =>
    import("./pages/PasswordRecoveryPages").then((module) => ({
        default: module.TherapistResetPassword
    }))
);
const ClientDashboard = lazy(() => import("./pages/ClientDashboard"));
const ClientAppointments = lazy(() => import("./pages/ClientAppointments"));
const ClientIntakeView = lazy(() => import("./pages/ClientIntakeView"));
const ClientConsent = lazy(() => import("./pages/ClientConsent"));
const TherapistClientConsent = lazy(() => import("./pages/TherapistClientConsent"));
const ClientPackages = lazy(() => import("./pages/ClientPackages"));
const ClientNotes = lazy(() => import("./pages/ClientNotes"));
const TherapistMessages = lazy(() => import("./pages/TherapistMessages"));
const ClientMessages = lazy(() => import("./pages/ClientMessages"));
const TherapistNotifications = lazy(() => import("./pages/TherapistNotifications"));
const TherapistNotificationSettings = lazy(() => import("./pages/TherapistNotificationSettings"));
const ClientNotifications = lazy(() => import("./pages/ClientNotifications"));
const ClientPortalLayout = lazy(() =>
    import("./components/ClientPortalLayout")
);

const CLIENT_PORTAL_PATHS = new Set([
    "/client-dashboard",
    "/client-appointments",
    "/client-intake",
    "/client-consent",
    "/client-packages",
    "/client-notes",
    "/client-messages",
    "/client-notifications"
]);

const THERAPIST_PORTAL_PATHS = new Set([
    "/dashboard",
    "/subscription",
    "/messages",
    "/notifications",
    "/notification-settings",
    "/edit-profile",
    "/packages",
    "/payment-history",
    "/analytics",
    "/financial-analytics",
    "/invoices",
    "/clients",
    "/appointments",
    "/enquiries"
]);

const NON_PROFILE_SINGLE_SEGMENT_PATHS = new Set([
    "/register",
    "/login",
    "/forgot-password",
    "/reset-password",
    "/client-register",
    "/client-login",
    "/client-forgot-password",
    "/client-reset-password",
    "/find-a-therapist"
]);

function getCachedUserName(role) {
    try {
        const key = role === "client" ? "unfazedClient" : "unfazedTherapist";
        const profile = JSON.parse(window.localStorage.getItem(key) || "null");
        return typeof profile?.name === "string" ? profile.name : "";
    } catch {
        return "";
    }
}

function AuthDocumentTitle() {
    const { sessions } = useAuth();
    const { pathname } = useLocation();

    useEffect(() => {
        const path = pathname.replace(/\/+$/, "") || "/";
        const isTherapistPublicProfile = path.startsWith("/therapist/");
        const isLegacyPublicProfile =
            /^\/[^/]+$/.test(path) &&
            !NON_PROFILE_SINGLE_SEGMENT_PATHS.has(path);

        if (isTherapistPublicProfile || isLegacyPublicProfile) {
            return;
        }

        let role = null;
        if (CLIENT_PORTAL_PATHS.has(path)) {
            role = "client";
        } else if (
            THERAPIST_PORTAL_PATHS.has(path) ||
            path.startsWith("/clients/")
        ) {
            role = "therapist";
        } else if (path === "/") {
            const homeRoute = resolveHomeRoute(sessions);
            if (homeRoute.type !== "redirect") {
                document.title = DEFAULT_DOCUMENT_TITLE;
                return;
            }
            role = homeRoute.role;
        }

        const session = role ? sessions[role] : null;
        document.title = session?.ready && session.authenticated
            ? formatUserDocumentTitle(getCachedUserName(role))
            : DEFAULT_DOCUMENT_TITLE;
    }, [pathname, sessions]);

    return null;
}

// ==========================================
// THERAPIST PROTECTED ROUTE
// ==========================================

function ProtectedRoute({ children }) {
    const { sessions } = useAuth();
    const decision = resolveProtectedRoute("therapist", sessions);
    if (decision.type === "loading") {
        return <div className="dashboard-loading">Restoring session...</div>;
    }
    if (decision.type === "allow") return children;
    return (
        <Navigate
            to={decision.to}
            replace
            state={decision.to === AUTH_ROUTES.home
                ? { showPortalSelection: true }
                : undefined}
        />
    );
}

// ==========================================
// CLIENT PROTECTED ROUTE
// ==========================================

function ClientProtectedRoute({ children }) {
    const { sessions } = useAuth();
    const decision = resolveProtectedRoute("client", sessions);
    if (decision.type === "loading") {
        return <div className="dashboard-loading">Restoring session...</div>;
    }
    if (decision.type === "allow") return children;
    return (
        <Navigate
            to={decision.to}
            replace
            state={decision.to === AUTH_ROUTES.home
                ? { showPortalSelection: true }
                : undefined}
        />
    );
}

function ClientPortalRoute({ children }) {
    return (
        <ClientProtectedRoute>
            <ClientPortalLayout>{children}</ClientPortalLayout>
        </ClientProtectedRoute>
    );
}

// ==========================================
// HOME REDIRECT
// ==========================================

function HomeRedirect() {
    const { sessions } = useAuth();
    const { state } = useLocation();
    const decision = resolveHomeRoute(
        sessions,
        state?.showPortalSelection === true
    );

    if (decision.type === "loading") {
        return <div className="dashboard-loading">Restoring session...</div>;
    }
    if (decision.type === "redirect") {
        return <Navigate to={decision.to} replace />;
    }
    return <PortalSelection />;
}

// ==========================================
// MAIN APP
// ==========================================

function App() {
    return (
        <AuthProvider>
            <BrowserRouter>
                <AuthDocumentTitle />
                <Suspense fallback={<div className="dashboard-loading" role="status">Loading page...</div>}>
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
                <Route
                    path="/forgot-password"
                    element={<TherapistForgotPassword />}
                />
                <Route
                    path="/reset-password"
                    element={<TherapistResetPassword />}
                />

                {/* CLIENT AUTHENTICATION */}
                <Route
                    path="/client-invitation/:token"
                    element={<ClientInvitation />}
                />

                <Route
                    path="/client-register"
                    element={<ClientRegister />}
                />

                <Route
                    path="/client-register/:token"
                    element={<ClientRegister />}
                />

                <Route
                    path="/client-login"
                    element={<ClientLogin />}
                />
                <Route
                    path="/client-forgot-password"
                    element={<ClientForgotPassword />}
                />
                <Route
                    path="/client-reset-password"
                    element={<ClientResetPassword />}
                />

                {/* CLIENT DASHBOARD */}
                <Route
                    path="/client-dashboard"
                    element={
                        <ClientPortalRoute>
                            <ClientDashboard />
                        </ClientPortalRoute>
                    }
                />

                {/* CLIENT APPOINTMENTS */}
                <Route
                    path="/client-appointments"
                    element={
                        <ClientPortalRoute>
                            <ClientAppointments />
                        </ClientPortalRoute>
                    }
                />

                {/* CLIENT INTAKE */}
                <Route
                    path="/client-intake"
                    element={
                        <ClientPortalRoute>
                            <ClientIntakeView />
                        </ClientPortalRoute>
                    }
                />

                {/* CLIENT CONSENT */}
                <Route
                    path="/client-consent"
                    element={
                        <ClientPortalRoute>
                            <ClientConsent />
                        </ClientPortalRoute>
                    }
                />

                {/* CLIENT PACKAGES */}
                <Route
                    path="/client-packages"
                    element={
                        <ClientPortalRoute>
                            <ClientPackages />
                        </ClientPortalRoute>
                    }
                />

                <Route
                    path="/client-notes"
                    element={
                        <ClientPortalRoute>
                            <ClientNotes />
                        </ClientPortalRoute>
                    }
                />

                <Route
                    path="/client-messages"
                    element={
                        <ClientPortalRoute>
                            <ClientMessages />
                        </ClientPortalRoute>
                    }
                />

                <Route
                    path="/client-notifications"
                    element={
                        <ClientPortalRoute>
                            <ClientNotifications />
                        </ClientPortalRoute>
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

                <Route
                    path="/subscription"
                    element={
                        <ProtectedRoute>
                            <Subscription />
                        </ProtectedRoute>
                    }
                />

                <Route
                    path="/messages"
                    element={
                        <ProtectedRoute>
                            <TherapistMessages />
                        </ProtectedRoute>
                    }
                />

                <Route
                    path="/notifications"
                    element={
                        <ProtectedRoute>
                            <TherapistNotifications />
                        </ProtectedRoute>
                    }
                />

                <Route
                    path="/notification-settings"
                    element={
                        <ProtectedRoute>
                            <TherapistNotificationSettings />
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
                    path="/analytics"
                    element={
                        <ProtectedRoute>
                            <TherapistFinancialAnalytics />
                        </ProtectedRoute>
                    }
                />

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

                <Route
                    path="/clients/:id/notes"
                    element={
                        <ProtectedRoute>
                            <TherapistNotes />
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

                {/* PUBLIC THERAPIST DIRECTORY */}
                <Route
                    path="/find-a-therapist"
                    element={<FindTherapist />}
                />

                {/* PUBLIC THERAPIST PROFILE */}
                <Route
                    path="/therapist/:therapistId"
                    element={<PublicProfile />}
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
                </Suspense>
            </BrowserRouter>
        </AuthProvider>
    );
}

export default App;
