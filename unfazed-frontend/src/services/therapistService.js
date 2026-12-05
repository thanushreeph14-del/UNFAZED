
import API_URL from "./api";

export const getMyProfile = async () => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(`${API_URL}/therapists/me`, {
        headers: {
            Authorization: `Bearer ${token}`
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to fetch profile");
    }

    return data.therapist;
};

export const updateMyProfile = async (profileData) => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(`${API_URL}/therapists/me`, {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(profileData)
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to update profile");
    }

    return data.therapist;
};

export const getPublicProfile = async (slug) => {
    const response = await fetch(
        `${API_URL}/therapists/public/${slug}`
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Therapist profile not found");
    }

    return data.therapist;
};
