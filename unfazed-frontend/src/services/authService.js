
import API_URL from "./api";
import { setAccessToken } from "./authSession";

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

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Registration failed");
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

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Login failed");
    }

    setAccessToken("therapist", data.token, data.expiresIn);
    return data;
};
