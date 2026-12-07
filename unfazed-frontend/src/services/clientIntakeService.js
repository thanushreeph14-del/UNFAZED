
import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

// =====================================
// THERAPIST: GET CLIENT INTAKE
// =====================================
export const getClientIntake = async (clientId) => {
    const response = await authenticatedFetch(
        "therapist",
        `${API_URL}/client-intake/${clientId}`,
        {
            method: "GET"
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
    const response = await authenticatedFetch(
        "therapist",
        `${API_URL}/client-intake/${clientId}`,
        {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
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
    const response = await authenticatedFetch(
        "client",
        `${API_URL}/client-portal/intake`,
        { method: "GET" }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Unable to fetch your intake information"
        );
    }

    return data.intake;
};
