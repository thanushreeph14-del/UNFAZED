
import API_URL from "./api";

// Fetch all enquiries
export const getMyEnquiries = async () => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(
        `${API_URL}/enquiries/my-enquiries`,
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
            data.message || "Unable to fetch enquiries"
        );
    }

    return data.enquiries;
};


// Update enquiry status
export const updateEnquiryStatus = async (id, status) => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(
        `${API_URL}/enquiries/${id}/status`,
        {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ status })
        }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Unable to update enquiry status"
        );
    }

    return data.enquiry;
};
