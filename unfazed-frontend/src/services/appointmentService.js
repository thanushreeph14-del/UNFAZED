
import API_URL from "./api";

// Get all appointments
export const getAppointments = async () => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(`${API_URL}/appointments`, {
        method: "GET",
        headers: {
            Authorization: `Bearer ${token}`
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to fetch appointments");
    }

    return data.appointments;
};

// Create appointment
export const createAppointment = async (appointmentData) => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(`${API_URL}/appointments`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(appointmentData)
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to create appointment");
    }

    return data.appointment;
};

// Update appointment status
export const updateAppointmentStatus = async (id, status) => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(`${API_URL}/appointments/${id}/status`, {
        method: "PATCH",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ status })
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to update appointment");
    }

    return data.appointment;
};
