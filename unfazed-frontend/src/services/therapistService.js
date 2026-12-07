
import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

export const getMyProfile = async () => {
    const response = await authenticatedFetch(
        "therapist",
        `${API_URL}/therapists/me`,
        { method: "GET" }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to fetch profile");
    }

    return data.therapist;
};

export const updateMyProfile = async (profileData) => {
    const response = await authenticatedFetch("therapist", `${API_URL}/therapists/me`, {
        method: "PUT",
        headers: {
            "Content-Type": "application/json"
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
        `${API_URL}/therapists/public/${encodeURIComponent(slug)}`
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Therapist profile not found");
    }

    return data.therapist;
};

export const getPublicTherapists = async () => {
    const response = await fetch(`${API_URL}/therapists/public`);
    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to fetch therapists");
    }

    return data.therapists;
};
