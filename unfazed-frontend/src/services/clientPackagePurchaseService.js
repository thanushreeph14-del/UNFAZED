
import API_URL from "./api";

// CREATE A PACKAGE PURCHASE
export const createPackagePurchase = async (packageId) => {
    const token = localStorage.getItem("unfazedClientToken");

    const response = await fetch(
        `${API_URL}/client-package-purchases`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ packageId })
        }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Unable to create package purchase"
        );
    }

    return data.purchase;
};

// GET CLIENT PACKAGE PURCHASE HISTORY
export const getMyPackagePurchases = async () => {
    const token = localStorage.getItem("unfazedClientToken");

    const response = await fetch(
        `${API_URL}/client-package-purchases`,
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
            data.message || "Unable to fetch package purchase history"
        );
    }

    return data.purchases;
};
