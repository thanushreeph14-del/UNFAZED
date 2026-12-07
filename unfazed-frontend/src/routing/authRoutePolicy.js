export const AUTH_ROUTES = Object.freeze({
    home: "/",
    therapistLogin: "/login",
    therapistRegister: "/register",
    therapistDashboard: "/dashboard",
    clientLogin: "/client-login",
    clientRegister: "/client-register",
    clientDashboard: "/client-dashboard"
});

export function resolveHomeRoute(sessions, showPortalSelection = false) {
    const therapist = sessions.therapist;
    const client = sessions.client;

    if (!therapist.ready || !client.ready) {
        return { type: "loading" };
    }

    if (
        showPortalSelection ||
        therapist.logoutRequested ||
        client.logoutRequested ||
        (therapist.authenticated && client.authenticated)
    ) {
        return { type: "selection" };
    }

    if (therapist.authenticated) {
        return {
            type: "redirect",
            role: "therapist",
            to: AUTH_ROUTES.therapistDashboard
        };
    }

    if (client.authenticated) {
        return {
            type: "redirect",
            role: "client",
            to: AUTH_ROUTES.clientDashboard
        };
    }

    return { type: "selection" };
}

export function resolveProtectedRoute(role, sessions) {
    const isTherapist = role === "therapist";
    const current = sessions[role];
    const otherRole = isTherapist ? "client" : "therapist";
    const other = sessions[otherRole];

    if (!current.ready) return { type: "loading" };
    if (current.authenticated) return { type: "allow" };
    if (current.logoutRequested) {
        return { type: "redirect", to: AUTH_ROUTES.home };
    }
    if (other.authenticated) {
        return {
            type: "redirect",
            to: isTherapist
                ? AUTH_ROUTES.clientDashboard
                : AUTH_ROUTES.therapistDashboard
        };
    }

    return {
        type: "redirect",
        to: isTherapist
            ? AUTH_ROUTES.therapistLogin
            : AUTH_ROUTES.clientLogin
    };
}

export function getSuccessfulLoginRoute(role) {
    return role === "client"
        ? AUTH_ROUTES.clientDashboard
        : AUTH_ROUTES.therapistDashboard;
}
