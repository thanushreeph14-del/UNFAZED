
import API_URL from "./api";

// Get all clients
export const getMyClients = async () => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(`${API_URL}/clients`, {
        method: "GET",
        headers: {
            Authorization: `Bearer ${token}`
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to fetch clients");
    }

    return data.clients;
};

// Add a new client
export const createClient = async (clientData) => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(`${API_URL}/clients`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(clientData)
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to add client");
    }

    return data.client;
};

// Update client details
export const updateClient = async (id, clientData) => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(`${API_URL}/clients/${id}`, {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(clientData)
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to update client");
    }

    return data.client;
};

// Delete a client
export const deleteClient = async (id) => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(`${API_URL}/clients/${id}`, {
        method: "DELETE",
        headers: {
            Authorization: `Bearer ${token}`
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to delete client");
    }

    return data;
};
