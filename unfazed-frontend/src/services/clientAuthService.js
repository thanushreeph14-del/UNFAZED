
import API_URL from "./api";

// Client Registration
export const registerClient = async (token, password) => {
    const response = await fetch(`${API_URL}/client-auth/register`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            token,
            password
        })
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Unable to register client"
        );
    }

    return data;
};

// Client Login
export const loginClient = async (email, password) => {
    const response = await fetch(`${API_URL}/client-auth/login`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            email,
            password
        })
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Unable to log in"
        );
    }

    return data;
};
