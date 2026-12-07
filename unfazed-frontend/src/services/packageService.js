
import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

// Common API request function
const packageRequest = async (endpoint, options = {}) => {
    const response = await authenticatedFetch(
        "therapist",
        `${API_URL}/packages${endpoint}`,
        {
            ...options,
            headers: {
                "Content-Type": "application/json",
                ...options.headers
            }
        }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Package request failed"
        );
    }

    return data;
};

// Create package
export const createPackage = async (packageData) => {
    return packageRequest("/", {
        method: "POST",
        body: JSON.stringify(packageData)
    });
};

// Get all therapist packages
export const getMyPackages = async () => {
    return packageRequest("/", {
        method: "GET"
    });
};

// Update package
export const updatePackage = async (packageId, packageData) => {
    return packageRequest(`/${packageId}`, {
        method: "PUT",
        body: JSON.stringify(packageData)
    });
};

// Delete package
export const deletePackage = async (packageId) => {
    return packageRequest(`/${packageId}`, {
        method: "DELETE"
    });
};
