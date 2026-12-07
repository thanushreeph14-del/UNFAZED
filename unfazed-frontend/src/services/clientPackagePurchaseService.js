
import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

// CREATE A PACKAGE PURCHASE
export const createPackagePurchase = async (packageId) => {
    const response = await authenticatedFetch(
        "client",
        `${API_URL}/client-package-purchases`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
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
    const response = await authenticatedFetch(
        "client",
        `${API_URL}/client-package-purchases`,
        {
            method: "GET"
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
