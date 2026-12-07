
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";

import {
    LayoutDashboard,
    Users,
    CalendarDays,
    MessageCircle,
    Settings,
    LogOut,
    UserRound,
    ArrowUpRight,
    Mail,
    Package,
    CreditCard,
    TrendingUp,
    Receipt,
    StickyNote,
    Bell
} from "lucide-react";

import { getMyProfile } from "../services/therapistService";
import { getMyClients } from "../services/clientService";
import { getAppointments } from "../services/appointmentService";
import NotificationBell from "../components/NotificationBell";
import { logoutSession } from "../services/authSession";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

function Dashboard() {
    const navigate = useNavigate();

    const [profile, setProfile] = useState(null);
    const [clientCount, setClientCount] = useState(0);
    const [appointmentCount, setAppointmentCount] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useDocumentTitle(profile?.name);

    useEffect(() => {
        const loadDashboard = async () => {
            try {
                const [therapist, clients, appointments] =
                    await Promise.all([
                        getMyProfile(),
                        getMyClients(),
                        getAppointments()
                    ]);

                setProfile(therapist);
                setClientCount(clients.length);
                setAppointmentCount(appointments.length);

                localStorage.setItem(
                    "unfazedTherapist",
                    JSON.stringify(therapist)
                );

            } catch (err) {
                setError(err.message);

                if (
                    err.message.toLowerCase().includes("token") ||
                    err.message.toLowerCase().includes("login")
                ) {
                    localStorage.removeItem("unfazedTherapist");
                    navigate("/login");
                }

            } finally {
                setLoading(false);
            }
        };

        loadDashboard();

    }, [navigate]);

    const handleLogout = async () => {
        localStorage.removeItem("unfazedTherapist");
        let logoutNotice;
        try {
            await logoutSession("therapist");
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

    if (loading) {
        return (
            <div className="dashboard-loading">
                Loading your dashboard...
            </div>
        );
    }

    if (error) {
        return (
            <div className="dashboard-loading">
                Error: {error}
            </div>
        );
    }

    return (
        <div className="dashboard-layout">

            {/* SIDEBAR */}
            <aside className="sidebar">

                <div className="sidebar-logo">
                    <h2>UNFAZED<span>.</span></h2>
                    <p>THERAPIST SPACE</p>
                </div>

                <p className="sidebar-label">WORKSPACE</p>

                <nav className="sidebar-nav">

                    <Link to="/dashboard" className="nav-item active">
                        <LayoutDashboard size={18} />
                        Dashboard
                    </Link>

                    <Link to="/clients" className="nav-item">
                        <Users size={18} />
                        Clients
                    </Link>

                    <Link to="/appointments" className="nav-item">
                        <CalendarDays size={18} />
                        Appointments
                    </Link>

                    <Link to="/enquiries" className="nav-item">
                        <Mail size={18} />
                        Enquiries
                    </Link>

                    <Link to="/clients" className="nav-item">
                        <StickyNote size={18} />
                        Clinical Notes
                    </Link>

                    <Link to="/packages" className="nav-item">
                        <Package size={18} />
                        Packages
                    </Link>

                    <Link to="/payment-history" className="nav-item">
                        <CreditCard size={18} />
                        Payment History
                    </Link>

                    {/* INVOICES */}
                    <Link to="/invoices" className="nav-item">
                        <Receipt size={18} />
                        Invoices
                    </Link>

                    {/* ANALYTICS */}
                    <Link to="/analytics" className="nav-item">
                        <TrendingUp size={18} />
                        Analytics
                    </Link>

                    <Link to="/subscription" className="nav-item">
                        <CreditCard size={18} />
                        Subscription
                    </Link>

                    <Link to="/messages" className="nav-item">
                        <MessageCircle size={18} />
                        Messages
                    </Link>

                    <Link to="/notification-settings" className="nav-item">
                        <Bell size={18} />
                        Notification Settings
                    </Link>

                </nav>

                <div className="sidebar-bottom">

                    <Link to="/edit-profile" className="nav-item">
                        <Settings size={18} />
                        Edit Profile
                    </Link>

                    <button
                        className="logout-button"
                        onClick={handleLogout}
                    >
                        <LogOut size={18} />
                        Logout
                    </button>

                </div>

            </aside>

            {/* MAIN DASHBOARD */}
            <main className="dashboard-main">

                <header className="dashboard-header">

                    <div>
                        <p>THERAPIST WORKSPACE</p>
                        <h2>Dashboard</h2>
                    </div>

                    <div className="header-actions">

                        <NotificationBell role="therapist" />

                        <div className="profile-avatar">
                            <UserRound size={20} />
                        </div>

                    </div>

                </header>

                {/* WELCOME SECTION */}
                <section className="welcome-section">

                    <div>
                        <p className="welcome-tag">
                            YOUR PRACTICE, YOUR SPACE
                        </p>

                        <h1>
                            Welcome back, {profile?.name || "Therapist"}!
                        </h1>

                        <p>
                            Here's an overview of your therapy practice.
                        </p>
                    </div>

                </section>

                {/* STATISTICS */}
                <section className="stats-grid">

                    <div className="stat-card">

                        <div className="stat-top">
                            <span>Total Clients</span>
                            <Users size={20} />
                        </div>

                        <h2>{clientCount}</h2>

                        <p>Registered clients in your practice</p>

                    </div>

                    <div className="stat-card">

                        <div className="stat-top">
                            <span>Appointments</span>
                            <CalendarDays size={20} />
                        </div>

                        <h2>{appointmentCount}</h2>

                        <p>Appointments in your practice</p>

                        <Link
                            to="/appointments"
                            className="edit-profile-link"
                        >
                            View Appointments
                            <ArrowUpRight size={15} />
                        </Link>

                    </div>

                    <div className="stat-card">

                        <div className="stat-top">
                            <span>Messages</span>
                            <MessageCircle size={20} />
                        </div>

                        <Link to="/messages" className="dashboard-message-link">
                            Open inbox <ArrowUpRight size={16} />
                        </Link>

                        <p>Private messages with your clients</p>

                    </div>

                </section>

                {/* DASHBOARD CONTENT */}
                <section className="dashboard-content">

                    <div className="content-card">

                        <div className="content-heading">
                            <h3>Your Practice Overview</h3>
                        </div>

                        <div className="empty-state">

                            <CalendarDays size={35} />

                            <h3>Your workspace is ready!</h3>

                            <p>
                                Your appointment and client management
                                features are available in your workspace.
                            </p>

                            <Link
                                to="/appointments"
                                className="edit-profile-link"
                            >
                                Manage Appointments
                                <ArrowUpRight size={15} />
                            </Link>

                        </div>

                    </div>

                    {/* THERAPIST PROFILE */}
                    <div className="content-card">

                        <div className="content-heading">

                            <h3>Therapist Profile</h3>

                            <Link
                                to="/edit-profile"
                                className="edit-profile-link"
                            >
                                Edit Profile
                                <ArrowUpRight size={15} />
                            </Link>

                        </div>

                        <div className="profile-details">

                            <p>
                                <strong>Name:</strong> {profile?.name}
                            </p>

                            <p>
                                <strong>Email:</strong> {profile?.email}
                            </p>

                            <p>
                                <strong>Public Link:</strong> /{profile?.slug}
                            </p>

                            <p>
                                <strong>Bio:</strong>{" "}
                                {profile?.bio || "No bio added yet."}
                            </p>

                            <p>
                                <strong>Specializations:</strong>{" "}
                                {profile?.specializations?.join(", ") || "Not added"}
                            </p>

                            <p>
                                <strong>Languages:</strong>{" "}
                                {profile?.languages?.join(", ") || "Not added"}
                            </p>

                        </div>

                    </div>

                </section>

                <footer className="dashboard-footer">
                    <p>
                        © 2026 UNFAZED. Your practice, thoughtfully managed.
                    </p>
                </footer>

            </main>

        </div>
    );
}

export default Dashboard;
