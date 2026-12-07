import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell } from "lucide-react";
import { getUnreadNotificationCount } from "../services/notificationService";
import { connectAuthenticatedSocket } from "../services/authSession";

function NotificationBell({ role = "therapist" }) {
    const [unreadCount, setUnreadCount] = useState(0);
    const [loadError, setLoadError] = useState("");

    useEffect(() => {
        let mounted = true;
        let socket;
        const refreshCount = async () => {
            try {
                const result = await getUnreadNotificationCount(role);
                if (mounted) {
                    setUnreadCount(result.unreadCount || 0);
                    setLoadError("");
                }
            } catch (requestError) {
                if (mounted) {
                    setUnreadCount(0);
                    setLoadError(requestError.message);
                }
            }
        };
        refreshCount();

        connectAuthenticatedSocket(role, {
            reconnection: true,
            autoConnect: false
        }).then((authenticatedSocket) => {
            if (!mounted) {
                authenticatedSocket.disconnect();
                return;
            }
            socket = authenticatedSocket;
            socket.on("notification:new", () => {
                if (mounted) setUnreadCount((count) => count + 1);
            });
            socket.on("notification:updated", refreshCount);
            socket.on("notifications:read-all", () => {
                if (mounted) setUnreadCount(0);
            });
            socket.on("notification:deleted", (notification) => {
                if (mounted && notification.wasUnread) {
                    setUnreadCount((count) => Math.max(0, count - 1));
                }
            });
            socket.on("connect_error", () => {
                if (mounted) {
                    setLoadError("Live notification updates are unavailable.");
                }
            });
            socket.connect();
        }).catch(() => {
            if (mounted) setLoadError("Live notification updates are unavailable.");
        });

        return () => {
            mounted = false;
            socket?.disconnect();
        };
    }, [role]);

    const destination = role === "client"
        ? "/client-notifications"
        : "/notifications";

    return (
        <Link
            to={destination}
            className="notification-bell"
            aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
            title={loadError || "Notifications"}
        >
            <Bell size={19} />
            {unreadCount > 0 && (
                <span className="notification-badge">
                    {unreadCount > 99 ? "99+" : unreadCount}
                </span>
            )}
        </Link>
    );
}

export default NotificationBell;
