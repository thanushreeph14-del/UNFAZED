
import API_URL from "./api";

// Get logged-in client's profile
export const getClientProfile = async () => {
    const token = localStorage.getItem("unfazedClientToken");

    const response = await fetch(
        `${API_URL}/client-portal/profile`,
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
            data.message || "Unable to fetch client profile"
        );
    }

    return data.client;
};
