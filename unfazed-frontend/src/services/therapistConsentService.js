
import API_URL from "./api";

// Get consent details for a specific client
export const getClientConsent = async (clientId) => {
    const token = localStorage.getItem("unfazedToken");

    if (!token) {
        throw new Error(
            "Please log in as a therapist to view consent details"
        );
    }

    const response = await fetch(
        `${API_URL}/therapist-consent/${clientId}`,
        {
            method: "GET",
            headers: {
                Authorization: `Bearer ${token}`
            }
        }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Unable to fetch client consent details"
        );
    }

    return data;
};
