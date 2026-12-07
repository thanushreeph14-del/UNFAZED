
import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

export const submitPublicEnquiry = async (slug, enquiry) => {
    const response = await fetch(
        `${API_URL}/enquiries/${encodeURIComponent(slug)}`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(enquiry)
        }
    );
    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to submit your enquiry");
    }

    return data;
};

// Fetch all enquiries
export const getMyEnquiries = async () => {
    const response = await authenticatedFetch(
        "therapist",
        `${API_URL}/enquiries/my-enquiries`,
        { method: "GET" }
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
    const response = await authenticatedFetch(
        "therapist",
        `${API_URL}/enquiries/${id}/status`,
        {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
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
