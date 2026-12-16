import { io } from "socket.io-client";
import { API_BASE_URL } from "../config/api";
import { parseJsonResponse } from "./responseParser";

const roles = ["therapist", "client"];
const tokens = { therapist: null, client: null };
const expirations = { therapist: 0, client: 0 };
const generations = { therapist: 0, client: 0 };
const sessionEpochs = { therapist: 0, client: 0 };
const refreshPromises = { therapist: null, client: null };
const restorePromises = { therapist: null, client: null };
const logoutPromises = { therapist: null, client: null };
const refreshTimers = { therapist: null, client: null };
const listeners = new Set();
const logoutStorageKeys = {
    therapist: "unfazedLogoutIntent.therapist",
    client: "unfazedLogoutIntent.client"
};
const logoutRequested = {
    therapist: readLogoutIntent("therapist"),
    client: readLogoutIntent("client")
};
const authState = {
    therapist: {
        ready: false,
        authenticated: false,
        logoutRequested: logoutRequested.therapist
    },
    client: {
        ready: false,
        authenticated: false,
        logoutRequested: logoutRequested.client
    }
};

function readLogoutIntent(role) {
    try {
        return typeof window !== "undefined" &&
            window.sessionStorage.getItem(logoutStorageKeys[role]) === "1";
    } catch {
        return false;
    }
}

function isLogoutRequested(role) {
    return logoutRequested[role] || readLogoutIntent(role);
}

function clearCachedProfile(role) {
    try {
        const key = role === "client" ? "unfazedClient" : "unfazedTherapist";
        window.localStorage.removeItem(key);
    } catch {
        // Storage may be unavailable in restricted browser contexts.
    }
}

function clearLegacyAuthenticationKeys() {
    try {
        window.localStorage.removeItem("unfazedToken");
        window.localStorage.removeItem("unfazedClientToken");
    } catch {
        // Storage may be unavailable in restricted browser contexts.
    }
}

function persistLogoutIntent(role) {
    logoutRequested[role] = true;
    try {
        window.sessionStorage.setItem(logoutStorageKeys[role], "1");
    } catch {
        // The in-memory logout barrier remains active for this page session.
    }
}

function clearLogoutIntent(role) {
    logoutRequested[role] = false;
    try {
        window.sessionStorage.removeItem(logoutStorageKeys[role]);
    } catch {
        // The in-memory logout barrier remains active for this page session.
    }
}

function notifyListeners() {
    for (const listener of listeners) {
        listener({
            therapist: { ...authState.therapist },
            client: { ...authState.client }
        });
    }
}

function assertRole(role) {
    if (!roles.includes(role)) throw new Error("Unknown authentication role");
}

function publish(role, ready = true) {
    authState[role] = {
        ready,
        authenticated: Boolean(tokens[role]),
        logoutRequested: logoutRequested[role]
    };
    notifyListeners();
}

function authBasePath(role) {
    return role === "client" ? "client-auth" : "auth";
}

async function requestCsrfToken(role) {
    const response = await fetch(
        `${API_BASE_URL}/${authBasePath(role)}/csrf`,
        {
            method: "POST",
            credentials: "include"
        }
    );
    const data = await parseJsonResponse(
        response,
        "Unable to verify session."
    );
    if (typeof data.csrfToken !== "string") {
        const error = new Error(data.message || "Unable to verify session.");
        error.status = response.status;
        throw error;
    }
    return data.csrfToken;
}

function scheduleRefresh(role) {
    if (refreshTimers[role]) clearTimeout(refreshTimers[role]);
    const delay = Math.max(
        1000,
        expirations[role] - Date.now() - 60_000
    );
    refreshTimers[role] = setTimeout(() => {
        refreshSession(role).catch(() => {});
    }, delay);
    if (typeof refreshTimers[role].unref === "function") {
        refreshTimers[role].unref();
    }
}

export function getAuthState() {
    return {
        therapist: { ...authState.therapist },
        client: { ...authState.client }
    };
}

export function getAccessToken(role) {
    assertRole(role);
    return tokens[role];
}

export function subscribeAuthState(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function setAccessToken(role, token, expiresIn = 900) {
    assertRole(role);
    clearLogoutIntent(role);
    clearCachedProfile(role);
    clearLegacyAuthenticationKeys();
    sessionEpochs[role] += 1;
    generations[role] += 1;
    tokens[role] = token;
    expirations[role] = Date.now() + Number(expiresIn) * 1000;
    publish(role);
    scheduleRefresh(role);
}

export function clearAccessToken(role) {
    assertRole(role);
    sessionEpochs[role] += 1;
    generations[role] += 1;
    tokens[role] = null;
    expirations[role] = 0;
    if (refreshTimers[role]) clearTimeout(refreshTimers[role]);
    refreshTimers[role] = null;
    publish(role);
}

function setRefreshedAccessToken(role, token, expiresIn) {
    if (isLogoutRequested(role)) {
        logoutRequested[role] = true;
        throw new Error("Authentication state changed during refresh.");
    }
    generations[role] += 1;
    tokens[role] = token;
    expirations[role] = Date.now() + Number(expiresIn) * 1000;
    publish(role);
    scheduleRefresh(role);
}

export async function refreshSession(role) {
    assertRole(role);
    if (isLogoutRequested(role)) {
        logoutRequested[role] = true;
        throw new Error("Session was ended by logout.");
    }
    if (refreshPromises[role]) return refreshPromises[role];

    const performRefresh = async () => {
        const requestGeneration = generations[role];
        if (isLogoutRequested(role)) {
            logoutRequested[role] = true;
            throw new Error("Session was ended by logout.");
        }
        let response;
        try {
            const csrfToken = await requestCsrfToken(role);
            if (
                generations[role] !== requestGeneration ||
                isLogoutRequested(role)
            ) {
                throw new Error("Authentication state changed during refresh.");
            }
            response = await fetch(
                `${API_BASE_URL}/${authBasePath(role)}/refresh`,
                {
                    method: "POST",
                    credentials: "include",
                    headers: { "X-CSRF-Token": csrfToken }
                }
            );
        } catch (error) {
            if (
                generations[role] !== requestGeneration ||
                isLogoutRequested(role)
            ) {
                throw new Error("Authentication state changed during refresh.");
            }
            if ([401, 403].includes(error.status)) {
                clearAccessToken(role);
                throw error;
            }
            throw new Error("Unable to reach the authentication service.");
        }

        let data;
        try {
            data = await parseJsonResponse(
                response,
                "Session expired. Please sign in again."
            );
        } catch (error) {
            if (
                generations[role] !== requestGeneration ||
                isLogoutRequested(role)
            ) {
                throw new Error("Authentication state changed during refresh.");
            }
            if ([401, 403].includes(error.status)) clearAccessToken(role);
            throw error;
        }
        if (
            generations[role] !== requestGeneration ||
            isLogoutRequested(role)
        ) {
            throw new Error("Authentication state changed during refresh.");
        }
        if (typeof data.token !== "string" || !data.token) {
            if ([401, 403].includes(response.status)) clearAccessToken(role);
            throw new Error(
                data.message || "Session expired. Please sign in again."
            );
        }
        setRefreshedAccessToken(role, data.token, data.expiresIn);
        return data.token;
    };
    const serializedRefresh = typeof navigator !== "undefined" &&
        navigator.locks?.request
        ? navigator.locks.request(
            `unfazed-refresh-${role}`,
            performRefresh
        )
        : performRefresh();

    refreshPromises[role] = Promise.resolve(serializedRefresh).finally(() => {
        refreshPromises[role] = null;
    });

    return refreshPromises[role];
}

export async function restoreSession(role) {
    assertRole(role);
    if (restorePromises[role]) return restorePromises[role];

    const restoreGeneration = generations[role];
    const restoration = (async () => {
        if (isLogoutRequested(role)) {
            logoutRequested[role] = true;
            publish(role, true);
            return;
        }

        try {
            await refreshSession(role);
        } catch {
            if (
                generations[role] === restoreGeneration &&
                !isLogoutRequested(role)
            ) {
                clearAccessToken(role);
            }
        } finally {
            authState[role] = {
                ready: true,
                authenticated: Boolean(tokens[role]),
                logoutRequested: logoutRequested[role]
            };
            notifyListeners();
        }
    })();

    restorePromises[role] = restoration.finally(() => {
        restorePromises[role] = null;
    });
    return restorePromises[role];
}

async function ensureAccessToken(role) {
    assertRole(role);
    if (isLogoutRequested(role)) {
        logoutRequested[role] = true;
        throw new Error("Session was ended by logout.");
    }
    if (
        tokens[role] &&
        expirations[role] - Date.now() > 60_000
    ) {
        return tokens[role];
    }
    return refreshSession(role);
}

export async function authenticatedFetch(role, input, options = {}) {
    const token = await ensureAccessToken(role);
    const requestEpoch = sessionEpochs[role];
    if (isLogoutRequested(role)) {
        throw new Error("Authentication state changed during request.");
    }
    const makeRequest = (accessToken) => {
        const headers = new Headers(options.headers || {});
        headers.set("Authorization", `Bearer ${accessToken}`);
        return fetch(input, {
            ...options,
            credentials: "include",
            headers
        });
    };

    const response = await makeRequest(token);
    if (
        sessionEpochs[role] !== requestEpoch ||
        isLogoutRequested(role)
    ) {
        throw new Error("Authentication state changed during request.");
    }
    if (response.status !== 401) return response;

    try {
        const refreshedToken = await refreshSession(role);
        if (
            sessionEpochs[role] !== requestEpoch ||
            isLogoutRequested(role)
        ) {
            throw new Error("Authentication state changed during request.");
        }
        const retryResponse = await makeRequest(refreshedToken);
        if (
            sessionEpochs[role] !== requestEpoch ||
            isLogoutRequested(role)
        ) {
            throw new Error("Authentication state changed during request.");
        }
        return retryResponse;
    } catch {
        if (
            sessionEpochs[role] !== requestEpoch ||
            isLogoutRequested(role)
        ) {
            throw new Error("Authentication state changed during request.");
        }
        return response;
    }
}

function beginLocalLogout(role) {
    persistLogoutIntent(role);
    clearCachedProfile(role);
    clearLegacyAuthenticationKeys();
    clearAccessToken(role);
}

export function logoutSession(role) {
    assertRole(role);
    if (logoutPromises[role]) return logoutPromises[role];

    beginLocalLogout(role);
    const logout = (async () => {
        try {
            const csrfToken = await requestCsrfToken(role);
            const response = await fetch(
                `${API_BASE_URL}/${authBasePath(role)}/logout`,
                {
                    method: "POST",
                    credentials: "include",
                    headers: { "X-CSRF-Token": csrfToken }
                }
            );
            await parseJsonResponse(response, "Unable to log out", {
                allowEmpty: true
            });
        } finally {
            clearAccessToken(role);
        }
    })();
    logoutPromises[role] = logout.finally(() => {
        logoutPromises[role] = null;
    });
    return logoutPromises[role];
}

export async function logoutAllSessions(role) {
    assertRole(role);
    try {
        const token = await ensureAccessToken(role);
        const csrfToken = await requestCsrfToken(role);
        const response = await fetch(
            `${API_BASE_URL}/${authBasePath(role)}/logout-all`,
            {
                method: "POST",
                credentials: "include",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "X-CSRF-Token": csrfToken
                }
            }
        );
        const data = await parseJsonResponse(
            response,
            "Unable to log out on all devices",
            { allowEmpty: true }
        );
        return data || {};
    } finally {
        beginLocalLogout(role);
    }
}

export async function connectAuthenticatedSocket(role, options = {}) {
    const token = await ensureAccessToken(role);
    const socket = io(API_BASE_URL.replace(/\/api\/?$/, ""), {
        ...options,
        auth: { ...(options.auth || {}), token }
    });

    const unsubscribe = subscribeAuthState((state) => {
        const nextToken = tokens[role];
        if (!nextToken) {
            socket.disconnect();
            return;
        }
        socket.auth = { ...(socket.auth || {}), token: nextToken };
        if (state[role].authenticated && !socket.connected) {
            socket.connect();
        }
    });

    socket.on("disconnect", (reason) => {
        if (
            reason === "io server disconnect" &&
            tokens[role]
        ) {
            refreshSession(role).then((nextToken) => {
                socket.auth = { ...(socket.auth || {}), token: nextToken };
                socket.connect();
            }).catch(() => {});
        }
    });

    socket.on("connect_error", () => {
        if (!tokens[role]) return;
        refreshSession(role).then((nextToken) => {
            socket.auth = { ...(socket.auth || {}), token: nextToken };
            if (!socket.connected) socket.connect();
        }).catch(() => {});
    });

    const originalDisconnect = socket.disconnect.bind(socket);
    socket.disconnect = () => {
        unsubscribe();
        return originalDisconnect();
    };
    return socket;
}
