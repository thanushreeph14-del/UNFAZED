
import API_URL from "./api";

// =====================================
// THERAPIST: GET CLIENT INTAKE
// =====================================
export const getClientIntake = async (clientId) => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(
        `${API_URL}/client-intake/${clientId}`,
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
            data.message || "Unable to fetch client intake"
        );
    }

    return data.intake;
};

// =====================================
// THERAPIST: SAVE CLIENT INTAKE
// =====================================
export const saveClientIntake = async (clientId, intakeData) => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(
        `${API_URL}/client-intake/${clientId}`,
        {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify(intakeData)
        }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Unable to save client intake"
        );
    }

    return data.intake;
};

// =====================================
// CLIENT: GET OWN INTAKE INFORMATION
// =====================================
export const getMyClientIntake = async () => {
    const token = localStorage.getItem("unfazedClientToken");

    if (!token) {
        throw new Error(
            "Please log in to view your intake information"
        );
    }

    const response = await fetch(
        `${API_URL}/client-portal/intake`,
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
            data.message || "Unable to fetch your intake information"
        );
    }

    return data.intake;
};
