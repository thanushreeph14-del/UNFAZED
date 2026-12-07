import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

function endpoint(role) {
    return `${API_URL}/messages/${role === "client" ? "client" : "therapist"}`;
}

async function request(url, role, options = {}) {
    const response = await authenticatedFetch(role, url, {
        ...options,
        headers: {
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...options.headers
        }
    });
    const data = await response.json();
    if (!response.ok) {
        throw new Error(data.message || "Unable to complete messaging request");
    }
    return data;
}

export async function getMessageConversations(role) {
    const data = await request(`${endpoint(role)}/conversations`, role);
    return data.conversations;
}

export async function getConversationMessages(
    role,
    clientId,
    page = 1,
    limit = 30
) {
    const path = role === "client"
        ? endpoint(role)
        : `${endpoint(role)}/${encodeURIComponent(clientId)}`;
    return request(
        `${path}?page=${page}&limit=${limit}`,
        role
    );
}

export async function sendConversationMessage(role, clientId, text) {
    const path = role === "client"
        ? endpoint(role)
        : `${endpoint(role)}/${encodeURIComponent(clientId)}`;
    return request(path, role, {
        method: "POST",
        body: JSON.stringify({ text })
    });
}

export async function markConversationMessagesRead(role, clientId) {
    const path = role === "client"
        ? `${endpoint(role)}/read`
        : `${endpoint(role)}/${encodeURIComponent(clientId)}/read`;
    return request(path, role, { method: "PATCH" });
}
