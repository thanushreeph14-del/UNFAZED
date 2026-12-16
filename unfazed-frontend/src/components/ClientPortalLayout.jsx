import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
    Bell,
    CalendarDays,
    ClipboardList,
    FileText,
    History,
    LayoutDashboard,
    LogOut,
    Menu,
    MessageCircle,
    Package,
    ShieldCheck,
    UserRound,
    X
} from "lucide-react";
import NotificationBell from "./NotificationBell";
import { logoutSession } from "../services/authSession";
import "./ClientPortalLayout.css";

const CLIENT_NAVIGATION = [
    { label: "Dashboard", to: "/client-dashboard", icon: LayoutDashboard },
    { label: "My Profile", to: "/client-dashboard#profile", icon: UserRound },
    { label: "My Appointments", to: "/client-appointments", icon: CalendarDays },
    { label: "My Intake Form", to: "/client-intake", icon: ClipboardList },
    { label: "Consent & Privacy", to: "/client-consent", icon: ShieldCheck },
    { label: "Therapy Packages", to: "/client-packages", icon: Package },
    { label: "Shared Clinical Notes", to: "/client-notes", icon: FileText },
    { label: "Messages", to: "/client-messages", icon: MessageCircle },
    { label: "Notifications", to: "/client-notifications", icon: Bell },
    { label: "My Purchased Packages", to: "/client-dashboard#purchases", icon: History }
];

function isCurrentPage(item, location) {
    const [pathname, hash] = item.to.split("#");
    return location.pathname === pathname &&
        (hash ? location.hash === `#${hash}` : !location.hash);
}

function ClientPortalLayout({ children }) {
    const [drawerOpen, setDrawerOpen] = useState(false);
    const location = useLocation();
    const navigate = useNavigate();

    useEffect(() => {
        if (!drawerOpen) return undefined;
        const handleKeyDown = (event) => {
            if (event.key === "Escape") setDrawerOpen(false);
        };
        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [drawerOpen]);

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

    return (
        <div className="client-portal-shell">
            {drawerOpen && (
                <button
                    type="button"
                    className="client-portal-backdrop"
                    aria-label="Close navigation menu"
                    onClick={() => setDrawerOpen(false)}
                />
            )}

            <aside
                id="client-portal-sidebar"
                className={`client-portal-sidebar ${drawerOpen ? "is-open" : ""}`}
                aria-label="Client portal navigation"
            >
                <div className="client-portal-brand">
                    <span>UNFAZED<span className="client-portal-brand-period">.</span></span>
                    <small>CLIENT PORTAL</small>
                </div>

                <nav className="client-portal-nav" aria-label="Client portal">
                    {CLIENT_NAVIGATION.map((item) => {
                        const Icon = item.icon;
                        const active = isCurrentPage(item, location);
                        return (
                            <Link
                                key={item.label}
                                to={item.to}
                                className={`client-portal-nav-link ${active ? "is-active" : ""}`}
                                aria-current={active ? "page" : undefined}
                                onClick={() => setDrawerOpen(false)}
                            >
                                <Icon size={19} aria-hidden="true" />
                                <span>{item.label}</span>
                            </Link>
                        );
                    })}
                </nav>

                <button
                    type="button"
                    className="client-portal-logout"
                    onClick={handleLogout}
                >
                    <LogOut size={19} aria-hidden="true" />
                    <span>Logout</span>
                </button>
            </aside>

            <div className="client-portal-main">
                <header className="client-portal-topbar">
                    <button
                        type="button"
                        className="client-portal-menu-toggle"
                        aria-label={drawerOpen ? "Close navigation menu" : "Open navigation menu"}
                        aria-controls="client-portal-sidebar"
                        aria-expanded={drawerOpen}
                        onClick={() => setDrawerOpen((open) => !open)}
                    >
                        {drawerOpen ? <X size={22} /> : <Menu size={22} />}
                    </button>
                    <span className="client-portal-topbar-title">Client Portal</span>
                    <NotificationBell role="client" />
                </header>

                <div className="client-portal-content">
                    {children}
                </div>
            </div>
        </div>
    );
}

export default ClientPortalLayout;
