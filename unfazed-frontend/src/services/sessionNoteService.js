import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

export const getClientNotes = async (clientId) => {
    const response = await authenticatedFetch(
        "therapist",
        `${API_URL}/session-notes/client/${clientId}`,
        { method: "GET" }
    );
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to fetch notes");
    return data.notes;
};

export const createSessionNote = async (noteData) => {
    const response = await authenticatedFetch("therapist", `${API_URL}/session-notes`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(noteData)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to create note");
    return data.note;
};

export const updateSessionNote = async (noteId, noteData) => {
    const response = await authenticatedFetch("therapist", `${API_URL}/session-notes/${noteId}`, {
        method: "PUT",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(noteData)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to update note");
    return data.note;
};

export const shareSessionNote = async (noteId) => {
    const response = await authenticatedFetch(
        "therapist",
        `${API_URL}/session-notes/${noteId}/share`,
        { method: "PATCH" }
    );
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to share note");
    return data.note;
};

export const deleteSessionNote = async (noteId) => {
    const response = await authenticatedFetch(
        "therapist",
        `${API_URL}/session-notes/${noteId}`,
        { method: "DELETE" }
    );
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to delete note");
    return data;
};

export const getSharedNotes = async () => {
    const response = await authenticatedFetch(
        "client",
        `${API_URL}/client-portal/notes`,
        { method: "GET" }
    );
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to fetch shared notes");
    return data.notes;
};
