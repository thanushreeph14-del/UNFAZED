
import API_URL from "./api";
import { setAccessToken } from "./authSession";
import { parseJsonResponse } from "./responseParser";

// Register a new therapist
export const registerTherapist = async (therapistData) => {
    const response = await fetch(`${API_URL}/auth/register`, {
        method: "POST",
        credentials: "include",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(therapistData)
    });

    const data = await parseJsonResponse(response, "Registration failed");
    if (typeof data.token !== "string" || !data.token) {
        throw new Error("Therapist registration response was incomplete.");
    }

    setAccessToken("therapist", data.token, data.expiresIn);
    return data;
};

// Login therapist
export const loginTherapist = async (loginData) => {
    const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        credentials: "include",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(loginData)
    });

    const data = await parseJsonResponse(response, "Login failed");
    if (
        typeof data.token !== "string" ||
        !data.token ||
        !data.therapist ||
        typeof data.therapist !== "object" ||
        Array.isArray(data.therapist)
    ) {
        throw new Error("Therapist login response was incomplete.");
    }

    setAccessToken("therapist", data.token, data.expiresIn);
    return data;
};
