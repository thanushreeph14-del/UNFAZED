const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");
const Therapist = require("../models/Therapist");
const {
    cookieNames,
    readCookie,
    clearSessionCookies,
    createCsrfToken,
    setSessionCookies,
    setCsrfCookie,
    signAccessToken,
    revokeSession,
    findActiveRefreshSession,
    rotateRefreshToken,
    revokeRefreshToken,
    revokeAllSessions
} = require("../services/authSessionService");

async function isAccountActive(role, session) {
    if (role === "therapist") {
        return Boolean(await Therapist.exists({ _id: session.accountId }));
    }
    const account = await ClientAccount.exists({
        _id: session.accountId,
        client: session.clientId,
        therapist: session.therapistId,
        isActive: true
    });
    if (!account) return false;
    return Boolean(await Client.exists({
        _id: session.clientId,
        therapist: session.therapistId,
        status: "active"
    }));
}

function createRoleHandlers(role) {
    const names = cookieNames(role);

    async function csrf(req, res) {
        const refreshToken = readCookie(req, names.refresh);
        if (!refreshToken) {
            return res.status(401).json({
                message: "Session expired. Please sign in again."
            });
        }

        try {
            const session = await findActiveRefreshSession(role, refreshToken);
            if (!session || !await isAccountActive(role, session)) {
                if (session) await revokeSession(session._id, role);
                clearSessionCookies(res, role);
                return res.status(401).json({
                    message: "Session expired. Please sign in again."
                });
            }

            const csrfToken = createCsrfToken();
            setCsrfCookie(res, role, csrfToken, session.expiresAt);
            return res.status(200).json({ csrfToken });
        } catch (error) {
            console.error("Authentication CSRF bootstrap failed:", {
                role,
                name: error.name || "Error",
                code: error.code || "UNKNOWN"
            });
            return res.status(500).json({
                message: "Unable to verify session"
            });
        }
    }

    async function refresh(req, res) {
        const refreshToken = readCookie(req, names.refresh);
        if (!refreshToken) {
            clearSessionCookies(res, role);
            return res.status(401).json({
                message: "Session expired. Please sign in again."
            });
        }

        try {
            const result = await rotateRefreshToken(role, refreshToken);
            if (result.status !== "rotated") {
                clearSessionCookies(res, role);
                return res.status(401).json({
                    message: "Session expired. Please sign in again."
                });
            }

            if (!await isAccountActive(role, result.session)) {
                await revokeSession(result.session._id, role);
                clearSessionCookies(res, role);
                return res.status(401).json({
                    message: "Session expired. Please sign in again."
                });
            }

            const csrfToken = createCsrfToken();
            setSessionCookies(
                res,
                role,
                result.refreshToken,
                result.expiresAt,
                csrfToken
            );
            const access = signAccessToken(result.session);
            return res.status(200).json({
                message: "Session refreshed",
                token: access.token,
                expiresIn: access.expiresIn,
                csrfToken,
                role
            });
        } catch (error) {
            console.error("Authentication refresh failed:", {
                role,
                name: error.name || "Error",
                code: error.code || "UNKNOWN"
            });
            return res.status(500).json({
                message: "Unable to refresh session"
            });
        }
    }

    async function logout(req, res) {
        const refreshToken = readCookie(req, names.refresh);
        try {
            if (refreshToken) {
                await revokeRefreshToken(role, refreshToken);
            }
            clearSessionCookies(res, role);
            return res.status(200).json({ message: "Logged out" });
        } catch (error) {
            console.error("Authentication logout failed:", {
                role,
                name: error.name || "Error",
                code: error.code || "UNKNOWN"
            });
            clearSessionCookies(res, role);
            return res.status(500).json({
                message: "Unable to log out"
            });
        }
    }

    async function logoutAll(req, res) {
        try {
            await revokeAllSessions(role, req.authSession.accountId);
            clearSessionCookies(res, role);
            return res.status(200).json({ message: "Logged out on all devices" });
        } catch (error) {
            console.error("Authentication logout-all failed:", {
                role,
                name: error.name || "Error",
                code: error.code || "UNKNOWN"
            });
            return res.status(500).json({
                message: "Unable to log out on all devices"
            });
        }
    }

    return { csrf, refresh, logout, logoutAll };
}

module.exports = {
    createRoleHandlers
};
