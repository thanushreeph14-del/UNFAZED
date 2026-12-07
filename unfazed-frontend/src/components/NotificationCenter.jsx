import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowLeft,
    Bell,
    CheckCheck,
    Trash2
} from "lucide-react";
import {
    deleteNotification,
    getNotifications,
    markAllNotificationsRead,
    markNotificationRead
} from "../services/notificationService";

const notificationLabels = {
    new_message: "New message",
    appointment_booked: "Appointment booked",
    appointment_cancelled: "Appointment cancelled",
    appointment_rescheduled: "Appointment rescheduled",
    payment_captured: "Payment successful",
    session_reminder: "Upcoming session",
    invitation_accepted: "Client portal activated"
};

function NotificationCenter({ role }) {
    const isClient = role === "client";
    const dashboardPath = isClient ? "/client-dashboard" : "/dashboard";
    const [items, setItems] = useState([]);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const loadPage = useCallback(async (targetPage, append = false) => {
        try {
            const result = await getNotifications(role, targetPage, 20);
            setError("");
            setItems((current) =>
                append
                    ? [...current, ...result.notifications]
                    : result.notifications
            );
            setPage(targetPage);
            setHasMore(result.pagination.hasMore);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    }, [role]);

    useEffect(() => {
        let cancelled = false;
        const loadInitialPage = async () => {
            try {
                const result = await getNotifications(role, 1, 20);
                if (cancelled) return;
                setItems(result.notifications);
                setPage(1);
                setHasMore(result.pagination.hasMore);
                setError("");
            } catch (requestError) {
                if (!cancelled) setError(requestError.message);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        loadInitialPage();
        return () => {
            cancelled = true;
        };
    }, [role]);

    const handleMarkRead = async (id) => {
        setBusy(true);
        try {
            const result = await markNotificationRead(role, id);
            setItems((current) =>
                current.map((item) => item._id === id ? result.notification : item)
            );
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    };

    const handleMarkAllRead = async () => {
        setBusy(true);
        try {
            await markAllNotificationsRead(role);
            setItems((current) =>
                current.map((item) => ({ ...item, readAt: item.readAt || new Date() }))
            );
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    };

    const handleDelete = async (id) => {
        setBusy(true);
        try {
            await deleteNotification(role, id);
            setItems((current) => current.filter((item) => item._id !== id));
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <main className="notifications-page">
            <header className="notifications-header">
                <Link to={dashboardPath} className="messaging-back-link">
                    <ArrowLeft size={17} /> Dashboard
                </Link>
                <div className="notifications-heading-row">
                    <div>
                        <p className="messaging-eyebrow">YOUR UPDATES</p>
                        <h1>Notifications</h1>
                    </div>
                    <button
                        type="button"
                        className="notification-action-button"
                        onClick={handleMarkAllRead}
                        disabled={busy || !items.some((item) => !item.readAt)}
                    >
                        <CheckCheck size={17} /> Mark all read
                    </button>
                </div>
            </header>

            {error && <div className="messaging-alert">{error}</div>}
            <section className="notification-list-panel">
                {loading && items.length === 0 ? (
                    <p className="messaging-muted">Loading notifications…</p>
                ) : items.length === 0 ? (
                    <div className="notification-empty">
                        <Bell size={32} />
                        <h2>You're all caught up</h2>
                        <p>New messages and practice updates will appear here.</p>
                    </div>
                ) : (
                    <div className="notification-list">
                        {items.map((item) => (
                            <article
                                key={item._id}
                                className={`notification-item ${item.readAt ? "read" : "unread"}`}
                            >
                                <span className="notification-item-icon">
                                    <Bell size={18} />
                                </span>
                                <div className="notification-item-content">
                                    <div className="notification-item-heading">
                                        <strong>
                                            {notificationLabels[item.type] || item.title}
                                        </strong>
                                        {!item.readAt && <span>NEW</span>}
                                    </div>
                                    <p>{item.message}</p>
                                    <time dateTime={item.createdAt}>
                                        {new Date(item.createdAt).toLocaleString(
                                            "en-IN",
                                            {
                                                dateStyle: "medium",
                                                timeStyle: "short"
                                            }
                                        )}
                                    </time>
                                </div>
                                <div className="notification-item-actions">
                                    {!item.readAt && (
                                        <button
                                            type="button"
                                            onClick={() => handleMarkRead(item._id)}
                                            disabled={busy}
                                            title="Mark as read"
                                        >
                                            <CheckCheck size={17} />
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => handleDelete(item._id)}
                                        disabled={busy}
                                        title="Delete notification"
                                    >
                                        <Trash2 size={17} />
                                    </button>
                                </div>
                            </article>
                        ))}
                    </div>
                )}
                {hasMore && (
                    <button
                        type="button"
                        className="load-older-button"
                        disabled={loading}
                        onClick={() => {
                            setLoading(true);
                            loadPage(page + 1, true);
                        }}
                    >
                        {loading ? "Loading…" : "Load more"}
                    </button>
                )}
            </section>
        </main>
    );
}

export default NotificationCenter;
