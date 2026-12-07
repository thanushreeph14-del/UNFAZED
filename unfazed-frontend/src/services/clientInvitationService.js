
import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

export const createClientInvitation = async (clientId) => {
    const response = await authenticatedFetch("therapist", `${API_URL}/client-invitations`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ clientId })
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to create client invitation");
    }

    return data;
};
