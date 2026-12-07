
import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

// Get consent details for a specific client
export const getClientConsent = async (clientId) => {
    const response = await authenticatedFetch(
        "therapist",
        `${API_URL}/therapist-consent/${clientId}`,
        { method: "GET" }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Unable to fetch client consent details"
        );
    }

    return data;
};
