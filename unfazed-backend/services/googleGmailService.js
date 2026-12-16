const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const GOOGLE_AUTHORIZATION_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_SEND_URL =
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const GOOGLE_CALLBACK_PATH = "/api/email/google/oauth/callback";
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_ENV_PATH = path.resolve(__dirname, "..", ".env");
const oauthStates = new Map();

function createGoogleError(code, status) {
    const error = new Error(code);
    error.code = code;
    if (status) error.status = status;
    return error;
}

function getGoogleOAuthConfiguration(environment = process.env) {
    const config = {
        clientId: String(environment.GOOGLE_OAUTH_CLIENT_ID || "").trim(),
        clientSecret: String(environment.GOOGLE_OAUTH_CLIENT_SECRET || "").trim(),
        redirectUri: String(environment.GOOGLE_OAUTH_REDIRECT_URI || "").trim(),
        refreshToken: String(environment.GMAIL_REFRESH_TOKEN || "").trim()
    };
    if (!config.clientId && !config.clientSecret && !config.refreshToken) {
        return null;
    }

    const missing = [];
    if (!config.clientId) missing.push("GOOGLE_OAUTH_CLIENT_ID");
    if (!config.clientSecret) missing.push("GOOGLE_OAUTH_CLIENT_SECRET");
    if (!config.redirectUri) missing.push("GOOGLE_OAUTH_REDIRECT_URI");
    if (missing.length) {
        throw new Error(
            `Incomplete Google OAuth configuration; missing: ${missing.join(", ")}`
        );
    }

    let redirect;
    try {
        redirect = new URL(config.redirectUri);
    } catch {
        throw new Error("GOOGLE_OAUTH_REDIRECT_URI must be a valid URL.");
    }
    if (
        !["http:", "https:"].includes(redirect.protocol) ||
        redirect.username ||
        redirect.password ||
        redirect.pathname !== GOOGLE_CALLBACK_PATH ||
        redirect.search ||
        redirect.hash
    ) {
        throw new Error(
            `GOOGLE_OAUTH_REDIRECT_URI must end with ${GOOGLE_CALLBACK_PATH}.`
        );
    }
    if (
        environment.NODE_ENV === "production" &&
        redirect.protocol !== "https:"
    ) {
        throw new Error(
            "GOOGLE_OAUTH_REDIRECT_URI must use HTTPS in production."
        );
    }
    if (
        environment.NODE_ENV !== "production" &&
        !["localhost", "127.0.0.1", "::1"].includes(redirect.hostname)
    ) {
        throw new Error(
            "Development Google OAuth redirects must use a loopback host."
        );
    }
    return config;
}

function validateGoogleOAuthConfiguration(environment = process.env) {
    return Boolean(getGoogleOAuthConfiguration(environment));
}

function getGmailConfiguration(environment = process.env) {
    const oauth = getGoogleOAuthConfiguration(environment);
    if (!oauth || !oauth.refreshToken) return null;
    return oauth;
}

function removeExpiredStates() {
    const now = Date.now();
    for (const [state, entry] of oauthStates) {
        if (entry.expiresAt <= now) oauthStates.delete(state);
    }
}

function createAuthorizationRequest(environment = process.env) {
    const config = getGoogleOAuthConfiguration(environment);
    if (!config) {
        throw createGoogleError("GOOGLE_OAUTH_NOT_CONFIGURED");
    }

    removeExpiredStates();
    const state = crypto.randomBytes(32).toString("hex");
    const codeVerifier = crypto.randomBytes(32).toString("base64url");
    const codeChallenge = crypto
        .createHash("sha256")
        .update(codeVerifier)
        .digest("base64url");
    oauthStates.set(state, {
        codeVerifier,
        expiresAt: Date.now() + OAUTH_STATE_TTL_MS
    });

    const authorizationUrl = new URL(GOOGLE_AUTHORIZATION_URL);
    authorizationUrl.search = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: config.redirectUri,
        response_type: "code",
        scope: GMAIL_SEND_SCOPE,
        access_type: "offline",
        prompt: "consent",
        state,
        code_challenge: codeChallenge,
        code_challenge_method: "S256"
    }).toString();

    return { state, authorizationUrl: authorizationUrl.toString() };
}

function constantTimeStateMatches(state, cookieState) {
    if (
        typeof state !== "string" ||
        typeof cookieState !== "string" ||
        !/^[a-f0-9]{64}$/.test(state) ||
        !/^[a-f0-9]{64}$/.test(cookieState)
    ) {
        return false;
    }
    return crypto.timingSafeEqual(
        Buffer.from(state, "hex"),
        Buffer.from(cookieState, "hex")
    );
}

function consumeAuthorizationState(state, cookieState) {
    removeExpiredStates();
    const entry = oauthStates.get(state);
    if (
        !entry ||
        entry.expiresAt <= Date.now() ||
        !constantTimeStateMatches(state, cookieState)
    ) {
        return null;
    }
    oauthStates.delete(state);
    return entry.codeVerifier;
}

async function postGoogleForm(fields) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
        const response = await fetch(GOOGLE_TOKEN_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/x-www-form-urlencoded"
            },
            body: new URLSearchParams(fields),
            signal: controller.signal
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) {
            throw createGoogleError("GOOGLE_TOKEN_REQUEST_FAILED", response.status);
        }
        return data;
    } finally {
        clearTimeout(timeout);
    }
}

async function exchangeAuthorizationCode(code, codeVerifier) {
    const config = getGoogleOAuthConfiguration();
    if (!config || typeof code !== "string" || !code || !codeVerifier) {
        throw createGoogleError("GOOGLE_OAUTH_CALLBACK_INVALID");
    }
    const tokens = await postGoogleForm({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: "authorization_code",
        code_verifier: codeVerifier
    });
    const scopes = String(tokens?.scope || "").split(/\s+/);
    if (!scopes.includes(GMAIL_SEND_SCOPE)) {
        throw createGoogleError("GMAIL_SEND_SCOPE_NOT_GRANTED");
    }
    if (
        typeof tokens.refresh_token !== "string" ||
        !tokens.refresh_token ||
        /[\r\n]/.test(tokens.refresh_token)
    ) {
        throw createGoogleError("GOOGLE_REFRESH_TOKEN_NOT_ISSUED");
    }
    return tokens.refresh_token;
}

async function persistRefreshToken(refreshToken, envFilePath = DEFAULT_ENV_PATH) {
    if (
        typeof refreshToken !== "string" ||
        !refreshToken ||
        refreshToken.length > 4096 ||
        /[\r\n]/.test(refreshToken)
    ) {
        throw createGoogleError("GOOGLE_REFRESH_TOKEN_INVALID");
    }

    const fileInfo = await fs.lstat(envFilePath);
    if (!fileInfo.isFile() || fileInfo.isSymbolicLink()) {
        throw createGoogleError("BACKEND_ENV_FILE_INVALID");
    }
    const original = await fs.readFile(envFilePath, "utf8");
    const newline = original.includes("\r\n") ? "\r\n" : "\n";
    const hasTrailingNewline = original.endsWith("\n");
    const lines = original.split(/\r?\n/);
    if (hasTrailingNewline) lines.pop();
    if (lines.length === 1 && lines[0] === "") lines.pop();

    const tokenLine = `GMAIL_REFRESH_TOKEN=${JSON.stringify(refreshToken)}`;
    let found = false;
    const updatedLines = [];
    for (const line of lines) {
        if (/^\s*GMAIL_REFRESH_TOKEN\s*=/.test(line)) {
            if (!found) {
                updatedLines.push(tokenLine);
                found = true;
            }
        } else {
            updatedLines.push(line);
        }
    }
    if (!found) updatedLines.push(tokenLine);
    const updated = updatedLines.join(newline) +
        (hasTrailingNewline ? newline : "");
    const tempPath = path.join(
        path.dirname(envFilePath),
        `.${path.basename(envFilePath)}.${process.pid}.${crypto.randomBytes(8).toString("hex")}.tmp`
    );

    try {
        const file = await fs.open(tempPath, "wx", 0o600);
        try {
            await file.writeFile(updated, "utf8");
            await file.sync();
        } finally {
            await file.close();
        }
        if (process.platform !== "win32") {
            await fs.chmod(tempPath, 0o600);
        }
        await fs.rename(tempPath, envFilePath);
        process.env.GMAIL_REFRESH_TOKEN = refreshToken;
    } finally {
        await fs.rm(tempPath, { force: true });
    }
}

async function getAccessToken(config = getGmailConfiguration()) {
    if (!config) throw createGoogleError("GMAIL_OAUTH_NOT_CONFIGURED");
    const tokens = await postGoogleForm({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        refresh_token: config.refreshToken,
        grant_type: "refresh_token"
    });
    if (typeof tokens?.access_token !== "string" || !tokens.access_token) {
        throw createGoogleError("GOOGLE_ACCESS_TOKEN_NOT_ISSUED");
    }
    const scopes = String(tokens.scope || "").split(/\s+/);
    if (tokens.scope && !scopes.includes(GMAIL_SEND_SCOPE)) {
        throw createGoogleError("GMAIL_SEND_SCOPE_NOT_GRANTED");
    }
    return tokens.access_token;
}

function encodeMimeHeader(value) {
    if (/[\r\n]/.test(value)) {
        throw createGoogleError("GMAIL_MESSAGE_HEADER_INVALID");
    }
    if (/^[\x20-\x7e]*$/.test(value)) return value;
    return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function buildRawMessage({ from, to, subject, html }) {
    const body = Buffer.from(html, "utf8")
        .toString("base64")
        .match(/.{1,76}/g)
        .join("\r\n");
    const mimeMessage = [
        `From: ${encodeMimeHeader(from)}`,
        `To: ${encodeMimeHeader(to)}`,
        `Subject: ${encodeMimeHeader(subject)}`,
        "MIME-Version: 1.0",
        'Content-Type: text/html; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        body
    ].join("\r\n");
    return Buffer.from(mimeMessage, "utf8").toString("base64url");
}

async function sendGmailEmail({ config = getGmailConfiguration(), from, to, subject, html }) {
    const accessToken = await getAccessToken(config);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
        const response = await fetch(GMAIL_SEND_URL, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                raw: buildRawMessage({ from, to, subject, html })
            }),
            signal: controller.signal
        });
        const result = await response.json().catch(() => null);
        if (!response.ok) {
            throw createGoogleError("GMAIL_API_SEND_FAILED", response.status);
        }
        if (typeof result?.id !== "string" || !result.id) {
            throw createGoogleError("GMAIL_API_MESSAGE_ID_MISSING");
        }
        return { status: "sent", providerMessageId: result.id };
    } finally {
        clearTimeout(timeout);
    }
}

module.exports = {
    GOOGLE_CALLBACK_PATH,
    GMAIL_SEND_SCOPE,
    getGoogleOAuthConfiguration,
    getGmailConfiguration,
    validateGoogleOAuthConfiguration,
    createAuthorizationRequest,
    consumeAuthorizationState,
    exchangeAuthorizationCode,
    persistRefreshToken,
    getAccessToken,
    sendGmailEmail
};
