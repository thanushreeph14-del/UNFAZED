
import API_URL from "./api";

// Get client consent information
export const getConsentInformation = async () => {
    const token = localStorage.getItem("unfazedClientToken");

    if (!token) {
        throw new Error("Please log in to view your consent information");
    }

    const response = await fetch(
        `${API_URL}/client-portal/consent`,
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
            data.message || "Unable to fetch consent information"
        );
    }

    return data;
};

// Accept client consent
export const acceptConsent = async (consentTextVersion) => {
    const token = localStorage.getItem("unfazedClientToken");

    if (!token) {
        throw new Error("Please log in to accept consent");
    }

    const response = await fetch(
        `${API_URL}/client-portal/consent/accept`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({
                agreed: true,
                consentTextVersion
            })
        }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Unable to record consent"
        );
    }

    return data;
};

// Withdraw client consent
export const withdrawConsent = async () => {
    const token = localStorage.getItem("unfazedClientToken");

    if (!token) {
        throw new Error("Please log in to withdraw consent");
    }

    const response = await fetch(
        `${API_URL}/client-portal/consent/withdraw`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${token}`
            }
        }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Unable to withdraw consent"
        );
    }

    return data;
};
