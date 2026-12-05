
import API_URL from "./api";

// Get logged-in client's appointments
export const getClientAppointments = async () => {
    const token = localStorage.getItem("unfazedClientToken");

    const response = await fetch(
        `${API_URL}/client-portal/appointments`,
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
            data.message || "Unable to fetch appointments"
        );
    }

    return data.appointments;
};
