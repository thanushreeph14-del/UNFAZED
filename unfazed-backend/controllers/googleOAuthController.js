const googleGmailService = require("../services/googleGmailService");

const STATE_COOKIE = "unfazed_gmail_oauth_state";
const OAUTH_COOKIE_PATH = "/api/email/google/oauth";
const STATE_COOKIE_MAX_AGE = 10 * 60 * 1000;

function isLocalRequest(req) {
    if (process.env.NODE_ENV === "production") return false;
    return [
        "127.0.0.1",
        "::1",
        "::ffff:127.0.0.1"
    ].includes(req.socket.remoteAddress);
}

function getCookie(req, name) {
    const cookieHeader = req.headers.cookie || "";
    for (const entry of cookieHeader.split(";")) {
        const separator = entry.indexOf("=");
        if (separator < 0 || entry.slice(0, separator).trim() !== name) {
            continue;
        }
        try {
            return decodeURIComponent(entry.slice(separator + 1).trim());
        } catch {
            return null;
        }
    }
    return null;
}

function clearStateCookie(res) {
    res.clearCookie(STATE_COOKIE, {
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        path: OAUTH_COOKIE_PATH
    });
}

function rejectNonLocalRequest(req, res) {
    if (isLocalRequest(req)) return false;
    res.status(403).type("text/plain").send(
        "Google email setup is available only from this development machine."
    );
    return true;
}

async function startGoogleOAuth(req, res) {
    res.set("Cache-Control", "no-store");
    res.set("Referrer-Policy", "no-referrer");
    if (rejectNonLocalRequest(req, res)) return;

    try {
        const { state, authorizationUrl } =
            googleGmailService.createAuthorizationRequest();
        res.cookie(STATE_COOKIE, state, {
            httpOnly: true,
            sameSite: "lax",
            secure: false,
            path: OAUTH_COOKIE_PATH,
            maxAge: STATE_COOKIE_MAX_AGE
        });
        return res.redirect(302, authorizationUrl);
    } catch (error) {
        console.error("Google OAuth setup could not start:", {
            code: error.code || "GOOGLE_OAUTH_CONFIGURATION_INVALID"
        });
        return res.status(503).type("text/plain").send(
            "Google OAuth is not configured. Check the backend OAuth settings."
        );
    }
}

async function completeGoogleOAuth(req, res) {
    res.set("Cache-Control", "no-store");
    res.set("Referrer-Policy", "no-referrer");
    if (rejectNonLocalRequest(req, res)) return;

    const state = req.query.state;
    const codeVerifier = googleGmailService.consumeAuthorizationState(
        state,
        getCookie(req, STATE_COOKIE)
    );
    clearStateCookie(res);
    if (!codeVerifier) {
        return res.status(403).type("text/plain").send(
            "Google OAuth state validation failed. Start authorization again."
        );
    }
    if (req.query.error) {
        return res.status(400).type("text/plain").send(
            "Google OAuth authorization was not completed."
        );
    }
    if (typeof req.query.code !== "string" || !req.query.code) {
        return res.status(400).type("text/plain").send(
            "Google did not return an authorization code."
        );
    }

    try {
        const refreshToken = await googleGmailService.exchangeAuthorizationCode(
            req.query.code,
            codeVerifier
        );
        await googleGmailService.persistRefreshToken(refreshToken);
        return res.status(200).type("text/plain").send(
            "Gmail authorization completed. The refresh token was stored in the backend environment."
        );
    } catch (error) {
        console.error("Google OAuth callback failed:", {
            code: error.code || "GOOGLE_OAUTH_CALLBACK_FAILED",
            status: error.status || undefined
        });
        return res.status(502).type("text/plain").send(
            "Google authorization could not be completed. Check backend logs for a safe error code and try again."
        );
    }
}

module.exports = {
    startGoogleOAuth,
    completeGoogleOAuth
};
