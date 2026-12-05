
import API_URL from "./api";

// Get therapist authentication token
const getToken = () => {
    const token = localStorage.getItem("unfazedToken");

    if (!token) {
        throw new Error("Please log in to continue");
    }

    return token;
};

// Common API request function
const packageRequest = async (endpoint, options = {}) => {
    const token = getToken();

    const response = await fetch(
        `${API_URL}/packages${endpoint}`,
        {
            ...options,
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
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
