
import API_URL from "./api";
import { setAccessToken } from "./authSession";
import { parseJsonResponse } from "./responseParser";

// Client Registration
export const registerClient = async (token, password) => {
    const response = await fetch(`${API_URL}/client-auth/register`, {
        method: "POST",
        credentials: "include",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            token,
            password
        })
    });

    return parseJsonResponse(response, "Unable to register client");
};

// Client Login
export const loginClient = async (email, password) => {
    const response = await fetch(`${API_URL}/client-auth/login`, {
        method: "POST",
        credentials: "include",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            email,
            password
        })
    });

    const data = await parseJsonResponse(response, "Unable to log in");
    if (
        typeof data.token !== "string" ||
        !data.token ||
        !data.client ||
        typeof data.client !== "object" ||
        Array.isArray(data.client)
    ) {
        throw new Error("Client login response was incomplete.");
    }

    setAccessToken("client", data.token, data.expiresIn);
    return data;
};
