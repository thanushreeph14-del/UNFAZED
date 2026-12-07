
import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

// Get client consent information
export const getConsentInformation = async () => {
    const response = await authenticatedFetch(
        "client",
        `${API_URL}/client-portal/consent`,
        { method: "GET" }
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
    const response = await authenticatedFetch(
        "client",
        `${API_URL}/client-portal/consent/accept`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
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
    const response = await authenticatedFetch(
        "client",
        `${API_URL}/client-portal/consent/withdraw`,
        { method: "POST" }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Unable to withdraw consent"
        );
    }

    return data;
};
