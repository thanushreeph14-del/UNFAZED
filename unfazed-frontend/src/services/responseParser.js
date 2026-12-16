function createResponseError(message, status) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function appendStatus(message, status) {
    return status ? `${message} (HTTP ${status})` : message;
}

export async function parseJsonResponse(
    response,
    fallbackMessage = "The request failed.",
    { allowEmpty = false } = {}
) {
    const body = await response.text();
    const trimmedBody = body.trim();
    let data = null;
    let malformedJson = false;

    if (trimmedBody) {
        try {
            data = JSON.parse(trimmedBody);
        } catch {
            malformedJson = true;
        }
    }

    if (!response.ok) {
        const backendMessage = data &&
            typeof data === "object" &&
            !Array.isArray(data) &&
            typeof data.message === "string" &&
            data.message.trim();
        const contentType = response.headers.get("content-type") || "";
        const plainTextMessage = malformedJson &&
            contentType.toLowerCase().startsWith("text/plain") &&
            trimmedBody.length <= 300 &&
            !trimmedBody.startsWith("<")
            ? trimmedBody
            : "";

        throw createResponseError(
            backendMessage ||
                plainTextMessage ||
                appendStatus(fallbackMessage, response.status),
            response.status
        );
    }

    if (!trimmedBody) {
        if (allowEmpty) return null;
        throw createResponseError(
            appendStatus("The server returned an empty response.", response.status),
            response.status
        );
    }

    if (malformedJson) {
        throw createResponseError(
            appendStatus("The server returned an invalid response.", response.status),
            response.status
        );
    }

    if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw createResponseError(
            appendStatus("The server returned an invalid JSON response.", response.status),
            response.status
        );
    }

    return data;
}
