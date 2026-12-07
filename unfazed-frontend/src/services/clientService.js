
import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

// Get all clients
export const getMyClients = async () => {
    const response = await authenticatedFetch("therapist", `${API_URL}/clients`, {
        method: "GET"
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to fetch clients");
    }

    return data.clients;
};

// Add a new client
export const createClient = async (clientData) => {
    const response = await authenticatedFetch("therapist", `${API_URL}/clients`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(clientData)
    });

    const data = await response.json();

    if (!response.ok) {
        const error = new Error(data.message || "Unable to add client");
        error.code = data.code;
        throw error;
    }

    return data.client;
};

// Update client details
export const updateClient = async (id, clientData) => {
    const response = await authenticatedFetch("therapist", `${API_URL}/clients/${id}`, {
        method: "PUT",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(clientData)
    });

    const data = await response.json();

    if (!response.ok) {
        const error = new Error(data.message || "Unable to update client");
        error.code = data.code;
        throw error;
    }

    return data.client;
};

// Delete a client
export const deleteClient = async (id) => {
    const response = await authenticatedFetch("therapist", `${API_URL}/clients/${id}`, {
        method: "DELETE"
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to delete client");
    }

    return data;
};
