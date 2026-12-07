
import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

// Get logged-in client's profile
export const getClientProfile = async () => {
    const response = await authenticatedFetch(
        "client",
        `${API_URL}/client-portal/profile`,
        { method: "GET" }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Unable to fetch client profile"
        );
    }

    return data.client;
};
