import API_URL from "./api";

const authPath = (role) => role === "client"
    ? "/client-auth"
    : "/auth";

async function postPasswordRecovery(role, endpoint, payload) {
    const response = await fetch(
        `${API_URL}${authPath(role)}/${endpoint}`,
        {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        }
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.message || "Unable to process the request.");
    }
    return data;
}

export function requestPasswordReset(role, email) {
    return postPasswordRecovery(role, "forgot-password", { email });
}

export function submitPasswordReset(role, token, password) {
    return postPasswordRecovery(role, "reset-password", {
        token,
        password
    });
}
