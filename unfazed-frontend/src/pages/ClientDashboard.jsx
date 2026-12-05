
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
    AlertCircle
} from "lucide-react";

import { getClientProfile } from "../services/clientPortalService";

import {
    getMyPackagePurchases
} from "../services/clientPackagePurchaseService";

function ClientDashboard() {
    const navigate = useNavigate();

    const [client, setClient] = useState(null);
    const [purchases, setPurchases] = useState([]);

    const [loading, setLoading] = useState(true);
    const [purchaseLoading, setPurchaseLoading] = useState(true);

    const [error, setError] = useState("");
    const [purchaseError, setPurchaseError] = useState("");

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

                setPurchases(
                    Array.isArray(purchaseData) ? purchaseData : []
                );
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

    const handleLogout = () => {
        localStorage.removeItem("unfazedClientToken");
        localStorage.removeItem("unfazedClient");

        navigate("/client-login", { replace: true });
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

        if (
            purchase.expiryDate &&
            new Date(purchase.expiryDate) < new Date()
        ) {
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
                    onClick={handleLogout}
                >
                    <LogOut size={18} />
                    Back to Login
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

                <button
                    className="client-logout-button"
                    onClick={handleLogout}
                >
                    <LogOut size={18} />
                    Logout
                </button>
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
                © {new Date().getFullYear()} UNFAZED.
                Your wellbeing, our priority.
            </footer>

        </div>
    );
}

export default ClientDashboard;
