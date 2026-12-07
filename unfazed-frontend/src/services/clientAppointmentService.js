
import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

// Get logged-in client's appointments
export const getClientAppointments = async () => {
    const response = await authenticatedFetch(
        "client",
        `${API_URL}/client-portal/appointments`,
        {
            method: "GET"
        }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Unable to fetch appointments"
        );
    }

    return data.appointments;
};
