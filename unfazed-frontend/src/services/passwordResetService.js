import API_URL from "./api";
import { parseJsonResponse } from "./responseParser";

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
    return parseJsonResponse(response, "Unable to process the request.");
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
