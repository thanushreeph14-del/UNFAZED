const assert = require("node:assert/strict");
const crypto = require("node:crypto");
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
    "SMTP_PASSWORD",
    "SMTP_FROM",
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
    SMTP_PASSWORD: "synthetic-password",
    SMTP_FROM: "UNFAZED <appointments@example.test>"
});

const sentMessages = [];
let smtpFailure = false;
const originalCreateTransport = nodemailer.createTransport;
nodemailer.createTransport = () => ({
    async sendMail(message) {
        if (smtpFailure) {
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

const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/client-auth", clientAuthRoutes);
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
    smtpFailure = false;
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
    if (server) {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
    await mongoose.disconnect();
    if (replicaSet) await replicaSet.stop();
    nodemailer.createTransport = originalCreateTransport;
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

function resetTokenFromLatestEmail() {
    const lastMessage = sentMessages.at(-1);
    assert.ok(lastMessage);
    const href = lastMessage.html.match(/href="([^"]+)"/)?.[1];
    assert.ok(href);
    const url = new URL(href);
    return new URLSearchParams(url.hash.slice(1)).get("token");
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

test("SMTP failures remain generic and do not expose email or reset tokens", async () => {
    smtpFailure = true;
    const logs = [];
    const originalConsoleError = console.error;
    console.error = (...values) => logs.push(values);
    try {
        const response = await requestReset("therapist", therapistFixture.email);
        assert.equal(response.status, 202);
        assert.match(response.body.message, /If an account exists/);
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
