const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { after, before, beforeEach, test } = require("node:test");
const bcrypt = require("bcryptjs");
const express = require("express");
const mongoose = require("mongoose");
const nodemailer = require("nodemailer");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

const TEST_ORIGIN = "http://localhost:5173";
const environmentKeys = [
    "NODE_ENV",
    "MONGO_URI",
    "JWT_SECRET",
    "AUTH_ACCESS_TOKEN_TTL_SECONDS",
    "AUTH_REFRESH_TOKEN_TTL_DAYS",
    "AUTH_JWT_ISSUER",
    "AUTH_JWT_AUDIENCE",
    "AUTH_COOKIE_SAME_SITE",
    "FRONTEND_URL",
    "CORS_ALLOWED_ORIGINS",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_SECURE",
    "SMTP_USER",
    "SMTP_PASS",
    "EMAIL_FROM",
    "RESEND_API_KEY",
    "GOOGLE_OAUTH_CLIENT_ID",
    "GOOGLE_OAUTH_CLIENT_SECRET",
    "GOOGLE_OAUTH_REDIRECT_URI",
    "GMAIL_REFRESH_TOKEN",
    "RATE_LIMIT_REDIS_URL"
];
const previousEnvironment = Object.fromEntries(
    environmentKeys.map((key) => [key, process.env[key]])
);
Object.assign(process.env, {
    NODE_ENV: "test",
    JWT_SECRET: "synthetic-password-reset-test-secret",
    AUTH_ACCESS_TOKEN_TTL_SECONDS: "300",
    AUTH_REFRESH_TOKEN_TTL_DAYS: "30",
    AUTH_JWT_ISSUER: "unfazed-api",
    AUTH_JWT_AUDIENCE: "unfazed-web",
    AUTH_COOKIE_SAME_SITE: "lax",
    FRONTEND_URL: TEST_ORIGIN,
    CORS_ALLOWED_ORIGINS: TEST_ORIGIN,
    SMTP_HOST: "synthetic.smtp.test",
    SMTP_PORT: "587",
    SMTP_SECURE: "false",
    SMTP_USER: "synthetic-user",
    SMTP_PASS: "synthetic-password",
    EMAIL_FROM: "UNFAZED <appointments@example.test>",
    RESEND_API_KEY: "",
    GOOGLE_OAUTH_CLIENT_ID: "",
    GOOGLE_OAUTH_CLIENT_SECRET: "",
    GOOGLE_OAUTH_REDIRECT_URI: "",
    GMAIL_REFRESH_TOKEN: ""
});

const sentMessages = [];
const originalFetch = global.fetch;
let smtpVerifyFailure = false;
let smtpSendFailure = false;
const originalCreateTransport = nodemailer.createTransport;
nodemailer.createTransport = () => ({
    async verify() {
        if (smtpVerifyFailure) {
            const error = new Error("synthetic SMTP verification failure");
            error.code = "EHOSTUNREACH";
            throw error;
        }
        return true;
    },
    async sendMail(message) {
        if (smtpSendFailure) {
            const error = new Error("synthetic SMTP failure");
            error.code = "EHOSTUNREACH";
            throw error;
        }
        sentMessages.push(message);
        return {
            accepted: [message.to],
            rejected: [],
            messageId: "synthetic-provider-message-id"
        };
    }
});

const Therapist = require("../models/Therapist");
const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");
const AuthSession = require("../models/AuthSession");
const PasswordResetToken = require("../models/PasswordResetToken");
const emailService = require("../services/emailService");
const originalSendLoginNotificationEmail =
    emailService.sendLoginNotificationEmail;
emailService.sendLoginNotificationEmail = async () => ({ status: "sent" });
const authMiddleware = require("../middleware/authMiddleware");
const clientAuthMiddleware = require(
    "../middleware/clientAuthMiddleware"
);
const authRoutes = require("../routes/authRoutes");
const clientAuthRoutes = require("../routes/clientAuthRoutes");
const {
    initializeRateLimiters,
    closeRateLimiters
} = require("../middleware/rateLimiters");
const {
    createAuthSession,
    signAccessToken
} = require("../services/authSessionService");
const { hashResetToken } = require("../services/passwordResetService");
const {
    buildPasswordResetUrl,
    validateSmtpConfiguration,
    validateEmailProviderConfiguration
} = emailService;
const { validateRuntimeEnvironment } = require(
    "../config/validateEnvironment"
);
const googleGmailService = require("../services/googleGmailService");
const googleOAuthRoutes = require("../routes/googleOAuthRoutes");

const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/client-auth", clientAuthRoutes);
app.use("/api/email/google", googleOAuthRoutes);
app.get("/test/therapist", authMiddleware, (req, res) =>
    res.json({ therapistId: req.therapistId.toString() })
);
app.get("/test/client", clientAuthMiddleware, (req, res) =>
    res.json({ clientId: req.clientId.toString() })
);

let replicaSet;
let server;
let baseUrl;
let therapistFixture;
let clientFixture;

before(async () => {
    replicaSet = await MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    const isolatedUri = replicaSet.getUri(
        "unfazed_password_reset_security_test"
    );
    assert.match(isolatedUri, /^mongodb:\/\/127\.0\.0\.1:/);
    assert.match(isolatedUri, /unfazed_password_reset_security_test/);
    await mongoose.connect(isolatedUri);
    await Promise.all([
        Therapist.init(),
        Client.init(),
        ClientAccount.init(),
        AuthSession.init(),
        PasswordResetToken.init()
    ]);
    await initializeRateLimiters({
        environment: {
            NODE_ENV: "test",
            RATE_LIMIT_WINDOW_MS: "60000",
            RATE_LIMIT_THERAPIST_PASSWORD_RESET_REQUEST_MAX: "100",
            RATE_LIMIT_THERAPIST_PASSWORD_RESET_SUBMIT_MAX: "100",
            RATE_LIMIT_CLIENT_PASSWORD_RESET_REQUEST_MAX: "100",
            RATE_LIMIT_CLIENT_PASSWORD_RESET_SUBMIT_MAX: "100",
            RATE_LIMIT_THERAPIST_LOGIN_MAX: "100",
            RATE_LIMIT_CLIENT_LOGIN_MAX: "100"
        },
        logger: { warn() {}, error() {} }
    });
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
        server.once("listening", resolve);
        server.once("error", reject);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(async () => {
    await Promise.all([
        PasswordResetToken.deleteMany({}),
        AuthSession.deleteMany({}),
        ClientAccount.deleteMany({}),
        Client.deleteMany({}),
        Therapist.deleteMany({})
    ]);
    sentMessages.length = 0;
    process.env.RESEND_API_KEY = "";
    process.env.GOOGLE_OAUTH_CLIENT_ID = "";
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = "";
    process.env.GOOGLE_OAUTH_REDIRECT_URI = "";
    process.env.GMAIL_REFRESH_TOKEN = "";
    smtpVerifyFailure = false;
    smtpSendFailure = false;
    const suffix = new mongoose.Types.ObjectId().toString();
    const therapistEmail = `therapist-${suffix}@example.test`;
    const clientEmail = `client-${suffix}@example.test`;
    therapistFixture = await Therapist.create({
        name: `<Therapist ${suffix}>`,
        email: therapistEmail,
        passwordHash: await bcrypt.hash("therapist-old-password", 4),
        slug: `therapist-${suffix}`
    });
    const client = await Client.create({
        therapist: therapistFixture._id,
        name: "Synthetic Client",
        email: clientEmail
    });
    const accountId = new mongoose.Types.ObjectId();
    await ClientAccount.collection.insertOne({
        _id: accountId,
        client: client._id,
        therapist: therapistFixture._id,
        email: clientEmail,
        passwordHash: await bcrypt.hash("client-old-password", 4),
        isVerified: true,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
    });
    clientFixture = { client, accountId, email: clientEmail };
});

after(async () => {
    await closeRateLimiters();
    emailService.sendLoginNotificationEmail =
        originalSendLoginNotificationEmail;
    if (server) {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
    await mongoose.disconnect();
    if (replicaSet) await replicaSet.stop();
    nodemailer.createTransport = originalCreateTransport;
    global.fetch = originalFetch;
    for (const key of environmentKeys) {
        if (previousEnvironment[key] === undefined) delete process.env[key];
        else process.env[key] = previousEnvironment[key];
    }
});

async function post(path, body, origin = TEST_ORIGIN) {
    const response = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: {
            Origin: origin,
            "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
    });
    return {
        status: response.status,
        headers: response.headers,
        body: await response.json()
    };
}

async function get(path, options = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
        redirect: "manual",
        ...options
    });
    return {
        status: response.status,
        headers: response.headers,
        body: await response.text()
    };
}

function resetTokenFromLatestEmail() {
    const url = resetUrlFromMessage(sentMessages.at(-1));
    return new URLSearchParams(url.hash.slice(1)).get("token");
}

function resetUrlFromLatestEmail() {
    return resetUrlFromMessage(sentMessages.at(-1));
}

function resetUrlFromMessage(lastMessage) {
    assert.ok(lastMessage);
    const href = lastMessage.html.match(/href="([^"]+)"/)?.[1];
    assert.ok(href);
    return new URL(href);
}

async function requestReset(role, email) {
    const path = role === "client"
        ? "/api/client-auth/forgot-password"
        : "/api/auth/forgot-password";
    return post(path, { email });
}

async function submitReset(role, token, password = "new-safe-password") {
    const path = role === "client"
        ? "/api/client-auth/reset-password"
        : "/api/auth/reset-password";
    return post(path, { token, password });
}

test("SMTP settings use the required names and validate incomplete configuration", () => {
    assert.equal(validateSmtpConfiguration({}), false);
    assert.equal(validateSmtpConfiguration({
        SMTP_HOST: "smtp.example.test",
        SMTP_PORT: "587",
        SMTP_SECURE: "false",
        SMTP_USER: "sender@example.test",
        SMTP_PASS: "synthetic-app-password",
        EMAIL_FROM: "UNFAZED <sender@example.test>"
    }), true);
    assert.throws(() => validateSmtpConfiguration({
        SMTP_HOST: "smtp.example.test",
        SMTP_PORT: "587",
        SMTP_SECURE: "false",
        SMTP_USER: "sender@example.test",
        EMAIL_FROM: "sender@example.test"
    }), /SMTP_PASS/);
    assert.throws(() => validateSmtpConfiguration({
        SMTP_HOST: "smtp.example.test",
        SMTP_PORT: "not-a-port",
        SMTP_SECURE: "false",
        SMTP_USER: "sender@example.test",
        SMTP_PASS: "synthetic-app-password",
        EMAIL_FROM: "sender@example.test"
    }), /SMTP_PORT/);
});

test("runtime validation keeps incomplete optional email providers non-fatal", () => {
    const baseEnvironment = {
        NODE_ENV: "development",
        MONGO_URI: "mongodb://127.0.0.1/unfazed",
        JWT_SECRET: "synthetic-runtime-validation-secret"
    };
    assert.doesNotThrow(() => validateRuntimeEnvironment(baseEnvironment));
    const partialSmtpConfiguration = {
        ...baseEnvironment,
        SMTP_HOST: "smtp.gmail.com",
        SMTP_PORT: "587",
        SMTP_SECURE: "false",
        SMTP_USER: "sender@example.test"
    };
    assert.doesNotThrow(() =>
        validateRuntimeEnvironment(partialSmtpConfiguration)
    );
    assert.throws(() =>
        validateEmailProviderConfiguration(partialSmtpConfiguration), /SMTP_PASS/
    );
    assert.equal(validateEmailProviderConfiguration({}), false);
    assert.equal(validateEmailProviderConfiguration({
        RESEND_API_KEY: "synthetic-resend-api-key",
        EMAIL_FROM: "UNFAZED <sender@example.test>"
    }), true);
    assert.throws(() => validateEmailProviderConfiguration({
        RESEND_API_KEY: "synthetic-resend-api-key"
    }), /EMAIL_FROM/);
    assert.doesNotThrow(() => validateRuntimeEnvironment({
        ...baseEnvironment,
        RESEND_API_KEY: "synthetic-resend-api-key"
    }));
    assert.doesNotThrow(() => validateRuntimeEnvironment({
        ...baseEnvironment,
        RESEND_API_KEY: "synthetic-resend-api-key",
        EMAIL_FROM: "UNFAZED <sender@example.test>"
    }));
    assert.doesNotThrow(() => validateRuntimeEnvironment({
        ...baseEnvironment,
        GOOGLE_OAUTH_CLIENT_ID: "synthetic-client-id",
        GOOGLE_OAUTH_CLIENT_SECRET: "synthetic-client-secret",
        GOOGLE_OAUTH_REDIRECT_URI:
            "http://localhost:5000/api/email/google/oauth/callback"
    }));
    const invalidGoogleOAuthConfiguration = {
        ...baseEnvironment,
        GOOGLE_OAUTH_CLIENT_ID: "synthetic-client-id",
        GOOGLE_OAUTH_CLIENT_SECRET: "synthetic-client-secret",
        GOOGLE_OAUTH_REDIRECT_URI:
            "http://localhost:5000/api/email/google/callback"
    };
    assert.doesNotThrow(() =>
        validateRuntimeEnvironment(invalidGoogleOAuthConfiguration)
    );
    assert.throws(() =>
        validateEmailProviderConfiguration(invalidGoogleOAuthConfiguration),
    /GOOGLE_OAUTH_REDIRECT_URI/);
});

test("password reset links use public HTTPS tunnel origins for both roles", () => {
    const previousFrontendUrl = process.env.FRONTEND_URL;
    const previousCorsOrigins = process.env.CORS_ALLOWED_ORIGINS;
    const previousNodeEnvironment = process.env.NODE_ENV;
    const frontendOrigin = "https://frontend-tunnel.example.com";
    const token = "a".repeat(64);

    process.env.FRONTEND_URL = frontendOrigin;
    process.env.CORS_ALLOWED_ORIGINS =
        `${frontendOrigin},${TEST_ORIGIN}`;
    try {
        for (const [role, route] of [
            ["therapist", "/reset-password"],
            ["client", "/client-reset-password"]
        ]) {
            const resetUrl = new URL(buildPasswordResetUrl(role, token));
            assert.equal(resetUrl.origin, frontendOrigin);
            assert.equal(resetUrl.pathname, route);
            assert.equal(resetUrl.search, "");
            assert.equal(
                new URLSearchParams(resetUrl.hash.slice(1)).get("token"),
                token
            );
        }
        assert.throws(
            () => buildPasswordResetUrl(
                "therapist",
                token,
                "http://192.168.1.45:5173"
            ),
            /public HTTPS origin/
        );
        assert.throws(
            () => buildPasswordResetUrl(
                "client",
                token,
                "https://192.168.1.45:5173"
            ),
            /public HTTPS origin/
        );
        assert.throws(
            () => buildPasswordResetUrl(
                "therapist",
                token,
                "http://frontend-tunnel.example.com"
            ),
            /public HTTPS origin/
        );
        assert.equal(
            new URL(buildPasswordResetUrl(
                "therapist",
                token,
                TEST_ORIGIN
            )).origin,
            TEST_ORIGIN
        );
        process.env.NODE_ENV = "production";
        assert.throws(
            () => buildPasswordResetUrl("client", token, TEST_ORIGIN),
            /public HTTPS origin/
        );
    } finally {
        if (previousNodeEnvironment === undefined) {
            delete process.env.NODE_ENV;
        } else {
            process.env.NODE_ENV = previousNodeEnvironment;
        }
        if (previousFrontendUrl === undefined) {
            delete process.env.FRONTEND_URL;
        } else {
            process.env.FRONTEND_URL = previousFrontendUrl;
        }
        if (previousCorsOrigins === undefined) {
            delete process.env.CORS_ALLOWED_ORIGINS;
        } else {
            process.env.CORS_ALLOWED_ORIGINS = previousCorsOrigins;
        }
    }
});

test("Google OAuth callback persists only its refresh-token setting", async () => {
    const envFile = path.join(
        os.tmpdir(),
        `unfazed-gmail-oauth-${crypto.randomBytes(8).toString("hex")}.env`
    );
    const previousRefreshToken = process.env.GMAIL_REFRESH_TOKEN;
    await fs.writeFile(
        envFile,
        "MONGO_URI=preserve-this\r\nGMAIL_REFRESH_TOKEN=old-token\r\nPORT=5000\r\n",
        "utf8"
    );
    try {
        await googleGmailService.persistRefreshToken(
            "1//synthetic-refresh-token",
            envFile
        );
        const contents = await fs.readFile(envFile, "utf8");
        assert.match(contents, /MONGO_URI=preserve-this/);
        assert.match(contents, /PORT=5000/);
        assert.ok(
            contents.includes(
                'GMAIL_REFRESH_TOKEN="1//synthetic-refresh-token"'
            )
        );
        assert.equal(
            (contents.match(/GMAIL_REFRESH_TOKEN=/g) || []).length,
            1
        );
        assert.equal(
            process.env.GMAIL_REFRESH_TOKEN,
            "1//synthetic-refresh-token"
        );
    } finally {
        if (previousRefreshToken === undefined) {
            delete process.env.GMAIL_REFRESH_TOKEN;
        } else {
            process.env.GMAIL_REFRESH_TOKEN = previousRefreshToken;
        }
        await fs.rm(envFile, { force: true });
    }
});

test("Google OAuth callback enforces state, PKCE, and hides returned tokens", async () => {
    process.env.GOOGLE_OAUTH_CLIENT_ID = "synthetic-client-id";
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = "synthetic-client-secret";
    process.env.GOOGLE_OAUTH_REDIRECT_URI =
        "http://localhost:5000/api/email/google/oauth/callback";
    const originalFetchOverride = global.fetch;
    const originalPersistRefreshToken =
        googleGmailService.persistRefreshToken;
    let persistedRefreshToken;
    let tokenExchangeBody;
    googleGmailService.persistRefreshToken = async (refreshToken) => {
        persistedRefreshToken = refreshToken;
    };
    global.fetch = async (input, options) => {
        const url = new URL(String(input));
        if (url.href === "https://oauth2.googleapis.com/token") {
            tokenExchangeBody = new URLSearchParams(options.body);
            return new Response(JSON.stringify({
                access_token: "synthetic-access-token",
                refresh_token: "1//synthetic-refresh-token",
                scope: googleGmailService.GMAIL_SEND_SCOPE,
                token_type: "Bearer"
            }), {
                status: 200,
                headers: { "Content-Type": "application/json" }
            });
        }
        return originalFetch(input, options);
    };

    try {
        const start = await get("/api/email/google/oauth/start");
        assert.equal(start.status, 302);
        const authorizationUrl = new URL(start.headers.get("location"));
        const cookieHeader = start.headers.get("set-cookie");
        const cookieValue = cookieHeader.match(
            /unfazed_gmail_oauth_state=([^;]+)/
        )?.[1];
        const state = authorizationUrl.searchParams.get("state");
        assert.ok(cookieValue);
        assert.equal(decodeURIComponent(cookieValue), state);
        assert.match(cookieHeader, /HttpOnly/i);
        assert.equal(
            authorizationUrl.searchParams.get("scope"),
            googleGmailService.GMAIL_SEND_SCOPE
        );
        assert.equal(
            authorizationUrl.searchParams.get("redirect_uri"),
            "http://localhost:5000/api/email/google/oauth/callback"
        );
        assert.equal(
            authorizationUrl.searchParams.get("code_challenge_method"),
            "S256"
        );
        assert.equal(authorizationUrl.searchParams.get("access_type"), "offline");

        const callbackPath = "/api/email/google/oauth/callback?" +
            new URLSearchParams({ code: "synthetic-code", state }).toString();
        const callback = await originalFetch(`${baseUrl}${callbackPath}`, {
            headers: {
                Cookie: `unfazed_gmail_oauth_state=${cookieValue}`
            },
            redirect: "manual"
        });
        const callbackBody = await callback.text();
        assert.equal(callback.status, 200);
        assert.match(callbackBody, /authorization completed/i);
        assert.doesNotMatch(callbackBody, /1\/\/synthetic-refresh-token/);
        assert.equal(
            persistedRefreshToken,
            "1//synthetic-refresh-token"
        );
        assert.equal(
            tokenExchangeBody.get("code_verifier")?.length >= 43,
            true
        );
        const replay = await originalFetch(`${baseUrl}${callbackPath}`, {
            headers: {
                Cookie: `unfazed_gmail_oauth_state=${cookieValue}`
            },
            redirect: "manual"
        });
        assert.equal(replay.status, 403);
    } finally {
        global.fetch = originalFetchOverride;
        googleGmailService.persistRefreshToken =
            originalPersistRefreshToken;
        process.env.GOOGLE_OAUTH_CLIENT_ID = "";
        process.env.GOOGLE_OAUTH_CLIENT_SECRET = "";
        process.env.GOOGLE_OAUTH_REDIRECT_URI = "";
    }
});

test("therapist reset requests send branded links and store only token hashes", async () => {
    const result = await requestReset("therapist", therapistFixture.email);
    const token = resetTokenFromLatestEmail();
    assert.equal(result.status, 202);
    assert.equal(result.body.message.includes(therapistFixture.email), false);
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].to, therapistFixture.email);
    assert.match(sentMessages[0].subject, /UNFAZED/);
    assert.match(sentMessages[0].html, /Reset password/);
    assert.match(sentMessages[0].html, /15 minutes/);
    assert.match(sentMessages[0].html, /&lt;Therapist/);
    assert.equal(resetUrlFromLatestEmail().pathname, "/reset-password");

    const stored = await PasswordResetToken.findOne({
        role: "therapist",
        accountId: therapistFixture._id
    }).select("+tokenHash");
    assert.ok(stored);
    assert.equal(stored.tokenHash, hashResetToken(token));
    assert.notEqual(stored.tokenHash, token);
    assert.equal(stored.expiresAt.getTime() - Date.now() <= 15 * 60 * 1000, true);
});

test("client reset requests use a separate account-scoped token", async () => {
    const result = await requestReset("client", clientFixture.email);
    assert.equal(result.status, 202);
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].to, clientFixture.email);
    assert.equal(
        resetUrlFromLatestEmail().pathname,
        "/client-reset-password"
    );
    const token = resetTokenFromLatestEmail();
    const stored = await PasswordResetToken.findOne({
        role: "client",
        accountId: clientFixture.accountId
    }).select("+tokenHash");
    assert.equal(stored.tokenHash, hashResetToken(token));
    assert.equal(await PasswordResetToken.countDocuments({
        role: "therapist"
    }), 0);
});

test("Resend sends independently scoped therapist and client reset emails", async () => {
    process.env.RESEND_API_KEY = "synthetic-resend-api-key";
    const providerRequests = [];
    global.fetch = async (input, options) => {
        const url = new URL(String(input));
        if (url.origin !== "https://api.resend.com") {
            return originalFetch(input, options);
        }
        assert.equal(
            options.headers.Authorization,
            "Bearer synthetic-resend-api-key"
        );
        const body = JSON.parse(options.body);
        providerRequests.push(body);
        sentMessages.push({
            to: body.to[0],
            subject: body.subject,
            html: body.html
        });
        return new Response(JSON.stringify({
            id: `synthetic-resend-${providerRequests.length}`
        }), {
            status: 200,
            headers: { "Content-Type": "application/json" }
        });
    };

    try {
        const therapistResult = await requestReset(
            "therapist",
            therapistFixture.email
        );
        const therapistUrl = resetUrlFromLatestEmail();
        const clientResult = await requestReset("client", clientFixture.email);
        const clientUrl = resetUrlFromLatestEmail();

        assert.equal(therapistResult.status, 202);
        assert.equal(clientResult.status, 202);
        assert.deepEqual(
            providerRequests.map((request) => request.to),
            [[therapistFixture.email], [clientFixture.email]]
        );
        assert.deepEqual(
            providerRequests.map((request) => request.from),
            [
                "UNFAZED <appointments@example.test>",
                "UNFAZED <appointments@example.test>"
            ]
        );
        assert.equal(therapistUrl.pathname, "/reset-password");
        assert.equal(clientUrl.pathname, "/client-reset-password");
        assert.match(therapistUrl.hash, /token=[a-f0-9]{64}/i);
        assert.match(clientUrl.hash, /token=[a-f0-9]{64}/i);
    } finally {
        global.fetch = originalFetch;
        process.env.RESEND_API_KEY = "";
    }
});

test("Gmail API is preferred and sends reset messages to each portal recipient", async () => {
    process.env.GOOGLE_OAUTH_CLIENT_ID = "synthetic-client-id";
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = "synthetic-client-secret";
    process.env.GOOGLE_OAUTH_REDIRECT_URI =
        "http://localhost:5000/api/email/google/oauth/callback";
    process.env.GMAIL_REFRESH_TOKEN = "1//synthetic-refresh-token";
    process.env.RESEND_API_KEY = "synthetic-resend-api-key";
    const originalFetchOverride = global.fetch;
    const originalConsoleInfo = console.info;
    const diagnosticLogs = [];
    const gmailRecipients = [];
    let tokenRefreshCount = 0;
    console.info = (...args) => diagnosticLogs.push(args);
    global.fetch = async (input, options) => {
        const url = new URL(String(input));
        if (url.href === "https://oauth2.googleapis.com/token") {
            const body = new URLSearchParams(options.body);
            assert.equal(body.get("grant_type"), "refresh_token");
            assert.equal(body.get("refresh_token"), "1//synthetic-refresh-token");
            tokenRefreshCount += 1;
            return new Response(JSON.stringify({
                access_token: "synthetic-gmail-access-token",
                scope: googleGmailService.GMAIL_SEND_SCOPE,
                token_type: "Bearer",
                expires_in: 3600
            }), {
                status: 200,
                headers: { "Content-Type": "application/json" }
            });
        }
        if (
            url.href ===
            "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
        ) {
            assert.equal(
                options.headers.Authorization,
                "Bearer synthetic-gmail-access-token"
            );
            const request = JSON.parse(options.body);
            const mime = Buffer.from(request.raw, "base64url").toString("utf8");
            const recipient = mime.match(/^To: (.+)$/m)?.[1];
            assert.ok(recipient);
            gmailRecipients.push(recipient);
            const separator = mime.indexOf("\r\n\r\n");
            const encodedHtml = mime.slice(separator + 4).replace(/\r\n/g, "");
            const html = Buffer.from(encodedHtml, "base64").toString("utf8");
            if (recipient === therapistFixture.email) {
                assert.match(html, /\/reset-password#token=/);
            } else {
                assert.match(html, /\/client-reset-password#token=/);
            }
            return new Response(JSON.stringify({
                id: `synthetic-gmail-message-${gmailRecipients.length}`
            }), {
                status: 200,
                headers: { "Content-Type": "application/json" }
            });
        }
        if (url.origin === "https://api.resend.com") {
            throw new Error("Gmail should take precedence over Resend.");
        }
        return originalFetch(input, options);
    };

    try {
        const therapistResult = await requestReset(
            "therapist",
            therapistFixture.email
        );
        const clientResult = await requestReset("client", clientFixture.email);
        assert.equal(therapistResult.status, 202);
        assert.equal(clientResult.status, 202);
        assert.deepEqual(
            gmailRecipients,
            [therapistFixture.email, clientFixture.email]
        );
        assert.equal(tokenRefreshCount, 4);
        assert.equal(sentMessages.length, 0);
        const logs = JSON.stringify(diagnosticLogs);
        assert.match(logs, /"provider":"gmail"/);
        assert.match(logs, /"outcome":"accepted"/);
        assert.doesNotMatch(logs, /reset-password|#token=|[a-f0-9]{64}/i);
        assert.ok(!logs.includes(therapistFixture.email));
        assert.ok(!logs.includes(clientFixture.email));
    } finally {
        global.fetch = originalFetchOverride;
        console.info = originalConsoleInfo;
        process.env.GOOGLE_OAUTH_CLIENT_ID = "";
        process.env.GOOGLE_OAUTH_CLIENT_SECRET = "";
        process.env.GOOGLE_OAUTH_REDIRECT_URI = "";
        process.env.GMAIL_REFRESH_TOKEN = "";
        process.env.RESEND_API_KEY = "";
    }
});

test("Gmail send failures are logged safely and do not fall back to Resend", async () => {
    const environmentKeys = [
        "GOOGLE_OAUTH_CLIENT_ID",
        "GOOGLE_OAUTH_CLIENT_SECRET",
        "GOOGLE_OAUTH_REDIRECT_URI",
        "GMAIL_REFRESH_TOKEN",
        "RESEND_API_KEY"
    ];
    const previousEnvironment = Object.fromEntries(
        environmentKeys.map((key) => [key, process.env[key]])
    );
    Object.assign(process.env, {
        GOOGLE_OAUTH_CLIENT_ID: "synthetic-client-id",
        GOOGLE_OAUTH_CLIENT_SECRET: "synthetic-client-secret",
        GOOGLE_OAUTH_REDIRECT_URI:
            "http://localhost:5000/api/email/google/oauth/callback",
        GMAIL_REFRESH_TOKEN: "1//synthetic-refresh-token",
        RESEND_API_KEY: "synthetic-resend-api-key"
    });

    const originalFetchOverride = global.fetch;
    const originalConsoleInfo = console.info;
    const originalConsoleError = console.error;
    const diagnosticLogs = [];
    let resendRequestCount = 0;
    console.info = (...args) => diagnosticLogs.push(args);
    console.error = (...args) => diagnosticLogs.push(args);
    global.fetch = async (input, options) => {
        const url = new URL(String(input));
        if (url.href === "https://oauth2.googleapis.com/token") {
            return new Response(JSON.stringify({
                access_token: "synthetic-gmail-access-token",
                scope: googleGmailService.GMAIL_SEND_SCOPE,
                token_type: "Bearer",
                expires_in: 3600
            }), {
                status: 200,
                headers: { "Content-Type": "application/json" }
            });
        }
        if (
            url.href ===
            "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
        ) {
            assert.equal(
                options.headers.Authorization,
                "Bearer synthetic-gmail-access-token"
            );
            return new Response(JSON.stringify({
                error: {
                    code: 403,
                    message: "Synthetic permission failure",
                    status: "PERMISSION_DENIED"
                }
            }), {
                status: 403,
                headers: { "Content-Type": "application/json" }
            });
        }
        if (url.origin === "https://api.resend.com") {
            resendRequestCount += 1;
            throw new Error("Resend must not be used as a send-failure fallback.");
        }
        return originalFetch(input, options);
    };

    try {
        const result = await requestReset("therapist", therapistFixture.email);
        assert.equal(result.status, 202);
        assert.equal(resendRequestCount, 0);

        const logs = JSON.stringify(diagnosticLogs);
        assert.match(logs, /"provider":"gmail"/);
        assert.match(logs, /"outcome":"failed"/);
        assert.match(logs, /GMAIL_API_SEND_FAILED/);
        assert.match(logs, /403/);
        assert.doesNotMatch(
            logs,
            /synthetic-(?:gmail-)?(?:access|refresh)-token|synthetic-resend-api-key|reset-password|#token=|[a-f0-9]{64}/i
        );
        assert.ok(!logs.includes(therapistFixture.email));
    } finally {
        global.fetch = originalFetchOverride;
        console.info = originalConsoleInfo;
        console.error = originalConsoleError;
        for (const key of environmentKeys) {
            if (previousEnvironment[key] === undefined) delete process.env[key];
            else process.env[key] = previousEnvironment[key];
        }
    }
});

test("known and unknown email addresses receive identical generic responses", async () => {
    const knownTherapist = await requestReset(
        "therapist",
        therapistFixture.email
    );
    const unknownTherapist = await requestReset(
        "therapist",
        "unknown@example.test"
    );
    assert.equal(knownTherapist.status, 202);
    assert.equal(unknownTherapist.status, 202);
    assert.deepEqual(knownTherapist.body, unknownTherapist.body);

    const knownClient = await requestReset("client", clientFixture.email);
    const unknownClient = await requestReset("client", "unknown@example.test");
    assert.equal(knownClient.status, 202);
    assert.equal(unknownClient.status, 202);
    assert.deepEqual(knownClient.body, unknownClient.body);
});

test("therapist reset updates the password and revokes existing sessions", async () => {
    await requestReset("therapist", therapistFixture.email);
    const token = resetTokenFromLatestEmail();
    const authSession = await createAuthSession({
        role: "therapist",
        accountId: therapistFixture._id
    });
    const oldAccessToken = signAccessToken(authSession.session).token;

    const result = await submitReset("therapist", token);
    assert.equal(result.status, 200);
    assert.ok(result.headers.getSetCookie().some((cookie) =>
        cookie.startsWith("unfazed_therapist_refresh=") &&
        /Max-Age=0/.test(cookie)
    ));
    assert.equal((await bcrypt.compare(
        "therapist-old-password",
        (await Therapist.findById(therapistFixture._id).select("+passwordHash"))
            .passwordHash
    )), false);
    assert.equal((await bcrypt.compare(
        "new-safe-password",
        (await Therapist.findById(therapistFixture._id).select("+passwordHash"))
            .passwordHash
    )), true);
    assert.ok((await AuthSession.findById(authSession.session._id)).revokedAt);
    const protectedResponse = await fetch(`${baseUrl}/test/therapist`, {
        headers: { Authorization: `Bearer ${oldAccessToken}` }
    });
    assert.equal(protectedResponse.status, 401);

    assert.equal((await post("/api/auth/login", {
        email: therapistFixture.email,
        password: "therapist-old-password"
    })).status, 401);
    assert.equal((await post("/api/auth/login", {
        email: therapistFixture.email,
        password: "new-safe-password"
    })).status, 200);
});

test("client reset updates only its client account and revokes client sessions", async () => {
    await requestReset("client", clientFixture.email);
    const token = resetTokenFromLatestEmail();
    const authSession = await createAuthSession({
        role: "client",
        accountId: clientFixture.accountId,
        clientId: clientFixture.client._id,
        therapistId: therapistFixture._id
    });
    const oldAccessToken = signAccessToken(authSession.session).token;

    const resetResult = await submitReset(
        "client",
        token,
        "new-client-password"
    );
    assert.equal(resetResult.status, 200);
    assert.ok(resetResult.headers.getSetCookie().some((cookie) =>
        cookie.startsWith("unfazed_client_refresh=") &&
        /Max-Age=0/.test(cookie)
    ));
    const account = await ClientAccount.findById(clientFixture.accountId)
        .select("+passwordHash");
    assert.equal(
        await bcrypt.compare("client-old-password", account.passwordHash),
        false
    );
    assert.equal(
        await bcrypt.compare("new-client-password", account.passwordHash),
        true
    );
    assert.ok((await AuthSession.findById(authSession.session._id)).revokedAt);
    const protectedResponse = await fetch(`${baseUrl}/test/client`, {
        headers: { Authorization: `Bearer ${oldAccessToken}` }
    });
    assert.equal(protectedResponse.status, 401);
    assert.equal((await post("/api/client-auth/login", {
        email: clientFixture.email,
        password: "client-old-password"
    })).status, 401);
    assert.equal((await post("/api/client-auth/login", {
        email: clientFixture.email,
        password: "new-client-password"
    })).status, 200);
});

test("reset tokens cannot cross therapist and client portal boundaries", async () => {
    await requestReset("therapist", therapistFixture.email);
    const therapistToken = resetTokenFromLatestEmail();
    assert.equal((await submitReset("client", therapistToken)).status, 400);

    await requestReset("client", clientFixture.email);
    const clientToken = resetTokenFromLatestEmail();
    assert.equal((await submitReset("therapist", clientToken)).status, 400);

    assert.equal(await PasswordResetToken.countDocuments({
        role: "therapist"
    }), 1);
    assert.equal(await PasswordResetToken.countDocuments({
        role: "client"
    }), 1);
});

test("matching therapist and client emails remain account-type scoped", async () => {
    await Client.updateOne(
        { _id: clientFixture.client._id },
        { $set: { email: therapistFixture.email } }
    );
    await ClientAccount.updateOne(
        { _id: clientFixture.accountId },
        { $set: { email: therapistFixture.email } }
    );
    clientFixture.email = therapistFixture.email;

    const suffix = new mongoose.Types.ObjectId().toString();
    const secondTherapist = await Therapist.create({
        name: "Another Synthetic Therapist",
        email: `another-therapist-${suffix}@example.test`,
        passwordHash: await bcrypt.hash("another-therapist-password", 4),
        slug: `another-therapist-${suffix}`
    });
    const duplicateEmailClient = await Client.create({
        therapist: secondTherapist._id,
        name: "Shared Email Client",
        email: therapistFixture.email
    });
    const duplicateEmailAccountId = new mongoose.Types.ObjectId();
    await ClientAccount.collection.insertOne({
        _id: duplicateEmailAccountId,
        client: duplicateEmailClient._id,
        therapist: secondTherapist._id,
        email: therapistFixture.email,
        passwordHash: await bcrypt.hash("shared-client-password", 4),
        isVerified: true,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
    });

    assert.equal(
        (await requestReset("client", therapistFixture.email)).status,
        202
    );
    assert.equal(sentMessages.length, 2);
    assert.ok(sentMessages.every((message) =>
        message.to === therapistFixture.email
    ));
    assert.ok(sentMessages.some((message) =>
        message.html.includes("Hello Synthetic Client,")
    ));
    assert.ok(sentMessages.some((message) =>
        message.html.includes("Hello Shared Email Client,")
    ));
    const clientResetAccounts = await PasswordResetToken.find({
        role: "client"
    }).select("accountId");
    assert.deepEqual(
        clientResetAccounts.map((record) => String(record.accountId)).sort(),
        [String(clientFixture.accountId), String(duplicateEmailAccountId)].sort()
    );
    assert.equal(
        await PasswordResetToken.countDocuments({ role: "therapist" }),
        0
    );

    assert.equal(
        (await requestReset("therapist", therapistFixture.email)).status,
        202
    );
    assert.equal(sentMessages.length, 3);
    assert.equal(sentMessages.at(-1).to, therapistFixture.email);
    assert.equal(
        await PasswordResetToken.countDocuments({
            role: "therapist",
            accountId: therapistFixture._id
        }),
        1
    );
    assert.equal(
        await PasswordResetToken.countDocuments({
            role: "client",
            accountId: therapistFixture._id
        }),
        0
    );
});

test("multiple registered therapist and client accounts can reset and log in", async () => {
    const suffix = new mongoose.Types.ObjectId().toString();
    const secondTherapistEmail = `therapist-second-${suffix}@example.test`;
    const secondTherapist = await Therapist.create({
        name: "Second Synthetic Therapist",
        email: secondTherapistEmail,
        passwordHash: await bcrypt.hash("therapist-second-old", 4),
        slug: `therapist-second-${suffix}`
    });
    const secondClientEmail = `client-second-${suffix}@example.test`;
    const secondClient = await Client.create({
        therapist: therapistFixture._id,
        name: "Second Synthetic Client",
        email: secondClientEmail
    });
    const secondClientAccountId = new mongoose.Types.ObjectId();
    await ClientAccount.collection.insertOne({
        _id: secondClientAccountId,
        client: secondClient._id,
        therapist: therapistFixture._id,
        email: secondClientEmail,
        passwordHash: await bcrypt.hash("client-second-old", 4),
        isVerified: true,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
    });
    const accounts = [
        {
            role: "therapist",
            email: therapistFixture.email,
            id: therapistFixture._id,
            oldPassword: "therapist-old-password",
            newPassword: "therapist-updated-one"
        },
        {
            role: "therapist",
            email: secondTherapistEmail,
            id: secondTherapist._id,
            oldPassword: "therapist-second-old",
            newPassword: "therapist-updated-two"
        },
        {
            role: "client",
            email: clientFixture.email,
            id: clientFixture.accountId,
            oldPassword: "client-old-password",
            newPassword: "client-updated-one"
        },
        {
            role: "client",
            email: secondClientEmail,
            id: secondClientAccountId,
            oldPassword: "client-second-old",
            newPassword: "client-updated-two"
        }
    ];

    for (const account of accounts) {
        const result = await requestReset(account.role, account.email);
        assert.equal(result.status, 202);
        assert.equal(sentMessages.at(-1).to, account.email);
        account.token = resetTokenFromLatestEmail();
    }

    for (const account of accounts) {
        const reset = await submitReset(
            account.role,
            account.token,
            account.newPassword
        );
        assert.equal(reset.status, 200);
        const Account = account.role === "therapist"
            ? Therapist
            : ClientAccount;
        const savedAccount = await Account.findById(account.id)
            .select("+passwordHash");
        assert.equal(
            await bcrypt.compare(account.oldPassword, savedAccount.passwordHash),
            false
        );
        assert.equal(
            await bcrypt.compare(account.newPassword, savedAccount.passwordHash),
            true
        );
        const loginPath = account.role === "therapist"
            ? "/api/auth/login"
            : "/api/client-auth/login";
        assert.equal((await post(loginPath, {
            email: account.email,
            password: account.oldPassword
        })).status, 401);
        assert.equal((await post(loginPath, {
            email: account.email,
            password: account.newPassword
        })).status, 200);
    }
});

test("invalid, expired, and already-used reset tokens are rejected", async () => {
    assert.equal((await submitReset("therapist", "f".repeat(64))).status, 400);
    const expiredToken = crypto.randomBytes(32).toString("hex");
    await PasswordResetToken.create({
        role: "therapist",
        accountId: therapistFixture._id,
        tokenHash: hashResetToken(expiredToken),
        expiresAt: new Date(Date.now() - 1000)
    });
    assert.equal((await submitReset("therapist", expiredToken)).status, 400);

    await requestReset("therapist", therapistFixture.email);
    const validToken = resetTokenFromLatestEmail();
    assert.equal((await submitReset("therapist", validToken)).status, 200);
    assert.equal((await submitReset("therapist", validToken)).status, 400);
});

test("successful password reset invalidates every outstanding reset link", async () => {
    await requestReset("therapist", therapistFixture.email);
    const firstToken = resetTokenFromLatestEmail();
    await requestReset("therapist", therapistFixture.email);
    const secondToken = resetTokenFromLatestEmail();
    assert.notEqual(firstToken, secondToken);

    assert.equal((await submitReset("therapist", firstToken)).status, 200);
    assert.equal((await submitReset("therapist", secondToken)).status, 400);
    assert.equal(await PasswordResetToken.countDocuments({
        role: "therapist",
        accountId: therapistFixture._id
    }), 0);
});

test("concurrent submissions can consume a reset token only once", async () => {
    await requestReset("therapist", therapistFixture.email);
    const token = resetTokenFromLatestEmail();
    const results = await Promise.all([
        submitReset("therapist", token, "concurrent-password-one"),
        submitReset("therapist", token, "concurrent-password-two")
    ]);
    assert.deepEqual(
        results.map((result) => result.status).sort(),
        [200, 400]
    );
});

test("inactive client accounts cannot receive or use password reset links", async () => {
    await ClientAccount.updateOne(
        { _id: clientFixture.accountId },
        { $set: { isActive: false } }
    );
    assert.equal((await requestReset("client", clientFixture.email)).status, 202);
    assert.equal(sentMessages.length, 0);
    assert.equal(await PasswordResetToken.countDocuments({ role: "client" }), 0);
});

test("SMTP unavailability gives known and unknown emails the same 503 response", async () => {
    smtpVerifyFailure = true;
    const logs = [];
    const originalConsoleError = console.error;
    console.error = (...values) => logs.push(values);
    try {
        const known = await requestReset("therapist", therapistFixture.email);
        const unknown = await requestReset(
            "therapist",
            "unknown@example.test"
        );
        assert.equal(known.status, 503);
        assert.equal(unknown.status, 503);
        assert.deepEqual(known.body, unknown.body);
        assert.match(known.body.message, /temporarily unavailable/);
        assert.equal(sentMessages.length, 0);
        assert.doesNotMatch(JSON.stringify(logs), /therapist-[a-f0-9]+@example\.test/i);
        assert.doesNotMatch(JSON.stringify(logs), /[a-f0-9]{64}/i);
    } finally {
        console.error = originalConsoleError;
    }
});

test("post-verification SMTP delivery failures keep the account response generic", async () => {
    smtpSendFailure = true;
    const logs = [];
    const originalConsoleError = console.error;
    console.error = (...values) => logs.push(values);
    try {
        const known = await requestReset("therapist", therapistFixture.email);
        const unknown = await requestReset(
            "therapist",
            "unknown@example.test"
        );
        assert.equal(known.status, 202);
        assert.equal(unknown.status, 202);
        assert.deepEqual(known.body, unknown.body);
        assert.equal(sentMessages.length, 0);
        assert.doesNotMatch(JSON.stringify(logs), /therapist-[a-f0-9]+@example\.test/i);
        assert.doesNotMatch(JSON.stringify(logs), /[a-f0-9]{64}/i);
    } finally {
        console.error = originalConsoleError;
    }
});
test("reset submissions reject invalid passwords and untrusted origins", async () => {
    await requestReset("therapist", therapistFixture.email);
    const token = resetTokenFromLatestEmail();
    assert.equal((await submitReset("therapist", token, "short")).status, 400);
    assert.equal((await post(
        "/api/auth/reset-password",
        { token, password: "valid-password" },
        "https://untrusted.example"
    )).status, 403);
    assert.equal(await PasswordResetToken.countDocuments({
        role: "therapist",
        accountId: therapistFixture._id
    }), 1);
});
