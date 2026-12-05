
import API_URL from "./api";

export const createClientInvitation = async (clientId) => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(`${API_URL}/client-invitations`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ clientId })
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to create client invitation");
    }

    return data;
};
