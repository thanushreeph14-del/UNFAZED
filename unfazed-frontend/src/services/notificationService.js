import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

function endpoint(role) {
    return `${API_URL}/notifications/${role === "client" ? "client" : "therapist"}`;
}

async function request(role, path, options = {}) {
    const response = await authenticatedFetch(role, `${endpoint(role)}${path}`, {
        ...options,
        headers: {
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...options.headers
        }
    });
    const data = await response.json();
    if (!response.ok) {
        throw new Error(data.message || "Unable to fetch notifications");
    }
    return data;
}

export function getNotifications(role, page = 1, limit = 20) {
    return request(role, `/?page=${page}&limit=${limit}`);
}

export function getUnreadNotificationCount(role) {
    return request(role, "/unread-count");
}

export function markNotificationRead(role, notificationId) {
    return request(
        role,
        `/${encodeURIComponent(notificationId)}/read`,
        { method: "PATCH" }
    );
}

export function markAllNotificationsRead(role) {
    return request(role, "/read-all", { method: "PATCH" });
}

export function deleteNotification(role, notificationId) {
    return request(
        role,
        `/${encodeURIComponent(notificationId)}`,
        { method: "DELETE" }
    );
}

export function getTherapistNotificationSettings() {
    return request("therapist", "/settings");
}

export function updateTherapistNotificationSettings(settings) {
    return request("therapist", "/settings", {
        method: "PUT",
        body: JSON.stringify(settings)
    });
}

export function getTherapistDeliveryHistory() {
    return request("therapist", "/delivery-history?limit=100");
}
