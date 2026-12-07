
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";

import {
    UserRound,
    CalendarDays,
    ClipboardList,
    ShieldCheck,
    LogOut,
    Heart,
    Mail,
    Phone,
    ArrowRight,
    Package,
    History,
    CheckCircle2,
    Clock,
    AlertCircle,
    FileText,
    MessageCircle,
    Bell,
    ArrowLeft
} from "lucide-react";

import { getClientProfile } from "../services/clientPortalService";
import NotificationBell from "../components/NotificationBell";

import {
    getMyPackagePurchases
} from "../services/clientPackagePurchaseService";
import { logoutSession } from "../services/authSession";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

const CURRENT_YEAR = new Date().getFullYear();

function ClientDashboard() {
    const navigate = useNavigate();

    const [client, setClient] = useState(null);
    const [purchases, setPurchases] = useState([]);

    const [loading, setLoading] = useState(true);
    const [purchaseLoading, setPurchaseLoading] = useState(true);

    const [error, setError] = useState("");
    const [purchaseError, setPurchaseError] = useState("");

    useDocumentTitle(client?.name);

    useEffect(() => {
        const loadDashboard = async () => {
            try {
                const data = await getClientProfile();

                setClient(data);

                localStorage.setItem(
                    "unfazedClient",
                    JSON.stringify(data)
                );
            } catch (err) {
                setError(
                    err.message || "Unable to load your profile."
                );
            } finally {
                setLoading(false);
            }

            try {
                const purchaseData = await getMyPackagePurchases();
                const now = Date.now();
                setPurchases(Array.isArray(purchaseData)
                    ? purchaseData.map((purchase) => ({
                        ...purchase,
                        expiredAtLoad: Boolean(
                            purchase.expiryDate &&
                            new Date(purchase.expiryDate).getTime() < now
                        )
                    }))
                    : []);
            } catch (err) {
                setPurchaseError(
                    err.message || "Unable to load purchase history."
                );
            } finally {
                setPurchaseLoading(false);
            }
        };

        loadDashboard();
    }, []);

    const handleLogout = async () => {
        localStorage.removeItem("unfazedClient");
        let logoutNotice;
        try {
            await logoutSession("client");
        } catch {
            logoutNotice =
                "The server could not confirm logout. Retry when your connection is restored.";
        } finally {
            navigate("/", {
                replace: true,
                state: logoutNotice ? { logoutNotice } : undefined
            });
        }
    };

    const formatDate = (date) => {
        if (!date) return "Not available";

        const parsedDate = new Date(date);

        if (Number.isNaN(parsedDate.getTime())) {
            return "Not available";
        }

        return parsedDate.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric"
        });
    };

    const getPackageStatus = (purchase) => {
        if (purchase.status !== "paid") {
            return purchase.status || "pending";
        }

        if (purchase.expiredAtLoad) {
            return "expired";
        }

        if (purchase.remainingSessions === 0) {
            return "completed";
        }

        return "active";
    };

    if (loading) {
        return (
            <div className="client-dashboard-page">
                <p>Loading your dashboard...</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="client-dashboard-page">
                <p className="client-error">{error}</p>

                <button
                    className="client-logout-button"
                    onClick={() => navigate("/client-dashboard", { replace: true })}
                >
                    <ArrowLeft size={18} />
                    Back to Home
                </button>
            </div>
        );
    }

    return (
        <div className="client-dashboard-page">

            <header className="client-dashboard-header">
                <div className="client-dashboard-logo">
                    UNFAZED
                </div>

                <div className="client-header-actions">
                    <NotificationBell role="client" />
                    <button
                        className="client-logout-button"
                        onClick={handleLogout}
                    >
                        <LogOut size={18} />
                        Logout
                    </button>
                </div>
            </header>

            <main className="client-dashboard-content">

                {/* WELCOME */}
                <section className="client-welcome-section">
                    <div>
                        <span className="client-dashboard-eyebrow">
                            YOUR PERSONAL SPACE
                        </span>

                        <h1>
                            Welcome back, {client.name}!
                        </h1>

                        <p>
                            Your journey towards better wellbeing
                            starts with taking one step at a time.
                        </p>
                    </div>

                    <div className="client-welcome-icon">
                        <Heart size={35} />
                    </div>
                </section>

                {/* PERSONAL INFORMATION */}
                <section className="client-dashboard-card">
                    <h2>My Personal Information</h2>

                    <div className="client-detail-item">
                        <UserRound size={20} />
                        <div>
                            <span>Full Name</span>
                            <p>{client.name}</p>
                        </div>
                    </div>

                    <div className="client-detail-item">
                        <Mail size={20} />
                        <div>
                            <span>Email Address</span>
                            <p>{client.email}</p>
                        </div>
                    </div>

                    <div className="client-detail-item">
                        <Phone size={20} />
                        <div>
                            <span>Phone Number</span>
                            <p>{client.phone || "Not provided"}</p>
                        </div>
                    </div>

                    <div className="client-detail-item">
                        <ShieldCheck size={20} />
                        <div>
                            <span>My Therapist</span>
                            <p>
                                {client.therapist?.name || "Not available"}
                            </p>
                        </div>
                    </div>
                </section>

                {/* DASHBOARD NAVIGATION */}
                <section className="client-dashboard-grid">

                    <Link
                        to="/client-appointments"
                        className="client-dashboard-card client-dashboard-link"
                    >
                        <div className="client-dashboard-card-icon">
                            <CalendarDays size={23} />
                        </div>

                        <h2>My Appointments</h2>

                        <p>
                            View your scheduled therapy sessions
                            and appointment details.
                        </p>

                        <span className="client-card-status">
                            View Appointments <ArrowRight size={15} />
                        </span>
                    </Link>

                    <Link
                        to="/client-intake"
                        className="client-dashboard-card client-dashboard-link"
                    >
                        <div className="client-dashboard-card-icon">
                            <ClipboardList size={23} />
                        </div>

                        <h2>My Intake Form</h2>

                        <p>
                            View your intake information, therapy goals
                            and emergency contact details.
                        </p>

                        <span className="client-card-status">
                            View Intake Form <ArrowRight size={15} />
                        </span>
                    </Link>

                    <Link
                        to="/client-consent"
                        className="client-dashboard-card client-dashboard-link"
                    >
                        <div className="client-dashboard-card-icon">
                            <ShieldCheck size={23} />
                        </div>

                        <h2>Consent & Privacy</h2>

                        <p>
                            Review your privacy information,
                            manage consent and view consent history.
                        </p>

                        <span className="client-card-status">
                            Manage Consent <ArrowRight size={15} />
                        </span>
                    </Link>

                    <Link
                        to="/client-packages"
                        className="client-dashboard-card client-dashboard-link"
                    >
                        <div className="client-dashboard-card-icon">
                            <Package size={23} />
                        </div>

                        <h2>Therapy Packages</h2>

                        <p>
                            Explore available therapy packages,
                            session details and package pricing.
                        </p>

                        <span className="client-card-status">
                            View Packages <ArrowRight size={15} />
                        </span>
                    </Link>

                    <Link
                        to="/client-notes"
                        className="client-dashboard-card client-dashboard-link"
                    >
                        <div className="client-dashboard-card-icon">
                            <FileText size={23} />
                        </div>
                        <h2>Shared Clinical Notes</h2>
                        <p>Review clinical notes your therapist has chosen to share with you.</p>
                        <span className="client-card-status">
                            View Shared Notes <ArrowRight size={15} />
                        </span>
                    </Link>

                    <Link
                        to="/client-messages"
                        className="client-dashboard-card client-dashboard-link"
                    >
                        <div className="client-dashboard-card-icon">
                            <MessageCircle size={23} />
                        </div>
                        <h2>Messages</h2>
                        <p>Send a private message to your therapist.</p>
                        <span className="client-card-status">
                            Open Messages <ArrowRight size={15} />
                        </span>
                    </Link>

                    <Link
                        to="/client-notifications"
                        className="client-dashboard-card client-dashboard-link"
                    >
                        <div className="client-dashboard-card-icon">
                            <Bell size={23} />
                        </div>
                        <h2>Notifications</h2>
                        <p>View messages and important practice updates.</p>
                        <span className="client-card-status">
                            View Notifications <ArrowRight size={15} />
                        </span>
                    </Link>

                </section>

                {/* PURCHASE HISTORY */}
                <section className="client-dashboard-card client-purchase-history">

                    <div className="client-purchase-heading">
                        <div>
                            <span className="client-dashboard-eyebrow">
                                YOUR PAYMENTS
                            </span>

                            <h2>My Purchased Packages</h2>

                            <p>
                                View your package purchases,
                                payment status and remaining sessions.
                            </p>
                        </div>

                        <History size={28} />
                    </div>

                    {purchaseLoading ? (
                        <p>Loading your purchase history...</p>
                    ) : purchaseError ? (
                        <p className="client-error">
                            {purchaseError}
                        </p>
                    ) : purchases.length === 0 ? (
                        <div className="client-purchase-empty">
                            <Package size={35} />

                            <h3>No purchases yet</h3>

                            <p>
                                Your purchased therapy packages
                                will appear here.
                            </p>

                            <Link
                                to="/client-packages"
                                className="client-card-status"
                            >
                                Explore Packages <ArrowRight size={15} />
                            </Link>
                        </div>
                    ) : (
                        <div className="client-purchase-list">

                            {purchases.map((purchase) => {
                                const status = getPackageStatus(purchase);

                                const packageName =
                                    purchase.packageSnapshot?.name ||
                                    "Therapy Package";

                                const totalSessions =
                                    purchase.totalSessions || 0;

                                const remainingSessions =
                                    purchase.remainingSessions || 0;

                                return (
                                    <div
                                        className="client-purchase-item"
                                        key={purchase._id}
                                    >
                                        <div className="client-purchase-item-header">
                                            <div>
                                                <h3>{packageName}</h3>

                                                <p>
                                                    Purchased:{" "}
                                                    {formatDate(purchase.createdAt)}
                                                </p>
                                            </div>

                                            <span className={`client-purchase-status ${status}`}>
                                                {status === "active" && (
                                                    <CheckCircle2 size={15} />
                                                )}

                                                {status === "pending" && (
                                                    <Clock size={15} />
                                                )}

                                                {status === "expired" && (
                                                    <AlertCircle size={15} />
                                                )}

                                                {status.toUpperCase()}
                                            </span>
                                        </div>

                                        <div className="client-purchase-details">

                                            <div>
                                                <span>Total Sessions</span>
                                                <strong>{totalSessions}</strong>
                                            </div>

                                            <div>
                                                <span>Remaining Sessions</span>
                                                <strong>{remainingSessions}</strong>
                                            </div>

                                            <div>
                                                <span>Package Price</span>
                                                <strong>
                                                    ₹{Number(
                                                        purchase.packageSnapshot?.price || 0
                                                    ).toLocaleString("en-IN")}
                                                </strong>
                                            </div>

                                            <div>
                                                <span>Expiry Date</span>
                                                <strong>
                                                    {formatDate(purchase.expiryDate)}
                                                </strong>
                                            </div>

                                        </div>
                                    </div>
                                );
                            })}

                        </div>
                    )}

                </section>

                {/* SUPPORT */}
                <section className="client-dashboard-support">
                    <div>
                        <h2>Your wellbeing matters.</h2>

                        <p>
                            UNFAZED provides a dedicated space
                            to stay connected with your therapist.
                        </p>
                    </div>

                    <Heart size={28} />
                </section>

            </main>

            <footer className="client-dashboard-footer">
                © {CURRENT_YEAR} UNFAZED.
                Your wellbeing, our priority.
            </footer>

        </div>
    );
}

export default ClientDashboard;
