const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");

const Therapist = require("../models/Therapist");
const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");
const authSessionService = require("../services/authSessionService");
const emailService = require("../services/emailService");
const googleGmailService = require("../services/googleGmailService");

const TEST_PASSWORD = "synthetic-login-password";
const environmentKeys = [
    "NODE_ENV",
    "GOOGLE_OAUTH_CLIENT_ID",
    "GOOGLE_OAUTH_CLIENT_SECRET",
    "GOOGLE_OAUTH_REDIRECT_URI",
    "GMAIL_REFRESH_TOKEN",
    "RESEND_API_KEY",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_SECURE",
    "SMTP_USER",
    "SMTP_PASS",
    "EMAIL_FROM"
];
const previousEnvironment = Object.fromEntries(
    environmentKeys.map((key) => [key, process.env[key]])
);
const originalTherapistFindOne = Therapist.findOne;
const originalClientAccountFindOne = ClientAccount.findOne;
const originalClientExists = Client.exists;
const originalCookieNames = authSessionService.cookieNames;
const originalReadCookie = authSessionService.readCookie;
const originalRevokeRefreshToken = authSessionService.revokeRefreshToken;
const originalCreateLoginSession = authSessionService.createLoginSession;
const originalSendLoginNotificationEmail =
    emailService.sendLoginNotificationEmail;
const originalSendGmailEmail = googleGmailService.sendGmailEmail;

let therapistFixture;
let clientFixture;
let notifications;
let deliverNotification;

Therapist.findOne = (filter) => ({
    select: async () => filter.email === therapistFixture?.email
        ? therapistFixture
        : null
});
ClientAccount.findOne = (filter) => ({
    select: async () => (
        filter.email === clientFixture?.email &&
        filter.isActive === true
    )
        ? clientFixture
        : null
});
Client.exists = async (filter) => (
    String(filter._id) === String(clientFixture?.client) &&
    String(filter.therapist) === String(clientFixture?.therapist) &&
    filter.status === "active"
)
    ? { _id: clientFixture.client }
    : null;
authSessionService.cookieNames = (role) => ({
    refresh: `${role}_refresh`
});
authSessionService.readCookie = () => null;
authSessionService.revokeRefreshToken = async () => {};
authSessionService.createLoginSession = async () => ({
    token: "synthetic-access-token",
    expiresIn: 300
});
emailService.sendLoginNotificationEmail = async (details) =>
    deliverNotification(details);

const { loginTherapist } = require("../controllers/authController");
const { loginClient } = require("../controllers/clientAuthController");

before(async () => {
    const passwordHash = await bcrypt.hash(TEST_PASSWORD, 4);
    therapistFixture = {
        _id: new mongoose.Types.ObjectId(),
        email: "therapist@example.test",
        name: "Therapist Example",
        passwordHash
    };
    clientFixture = {
        _id: new mongoose.Types.ObjectId(),
        client: new mongoose.Types.ObjectId(),
        therapist: new mongoose.Types.ObjectId(),
        email: "client@example.test",
        passwordHash,
        isActive: true
    };
    notifications = [];
    deliverNotification = async (details) => {
        notifications.push(details);
        return { status: "sent" };
    };
});

after(() => {
    for (const key of environmentKeys) {
        if (previousEnvironment[key] === undefined) delete process.env[key];
        else process.env[key] = previousEnvironment[key];
    }
    Therapist.findOne = originalTherapistFindOne;
    ClientAccount.findOne = originalClientAccountFindOne;
    Client.exists = originalClientExists;
    authSessionService.cookieNames = originalCookieNames;
    authSessionService.readCookie = originalReadCookie;
    authSessionService.revokeRefreshToken = originalRevokeRefreshToken;
    authSessionService.createLoginSession = originalCreateLoginSession;
    emailService.sendLoginNotificationEmail =
        originalSendLoginNotificationEmail;
    googleGmailService.sendGmailEmail = originalSendGmailEmail;
});

function createRequest(email, password, userAgent) {
    return {
        body: { email, password },
        get: (header) => header.toLowerCase() === "user-agent"
            ? userAgent
            : undefined
    };
}

function createResponse() {
    return {
        statusCode: null,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

test("successful therapist login sends one notification to the therapist", async () => {
    notifications.length = 0;
    const userAgent =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0 Safari/537.36";
    const response = createResponse();

    await loginTherapist(
        createRequest(therapistFixture.email, TEST_PASSWORD, userAgent),
        response
    );

    assert.equal(response.statusCode, 200);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].email, therapistFixture.email);
    assert.equal(notifications[0].name, therapistFixture.name);
    assert.equal(notifications[0].role, "therapist");
    assert.equal(notifications[0].userAgent, userAgent);
    assert.ok(notifications[0].loginAt instanceof Date);
    assert.equal("password" in notifications[0], false);
    assert.equal("token" in notifications[0], false);
});

test("successful client login sends one notification to the client account", async () => {
    notifications.length = 0;
    const userAgent =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile Safari/604.1";
    const response = createResponse();

    await loginClient(
        createRequest(clientFixture.email, TEST_PASSWORD, userAgent),
        response
    );

    assert.equal(response.statusCode, 200);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].email, clientFixture.email);
    assert.equal(notifications[0].role, "client");
    assert.equal(notifications[0].userAgent, userAgent);
    assert.ok(notifications[0].loginAt instanceof Date);
    assert.equal("password" in notifications[0], false);
    assert.equal("token" in notifications[0], false);
});

test("failed therapist and client logins send no notifications", async () => {
    notifications.length = 0;
    const therapistResponse = createResponse();
    const clientResponse = createResponse();

    await loginTherapist(
        createRequest(
            therapistFixture.email,
            "incorrect-password",
            "Mozilla/5.0 Chrome/125.0.0.0"
        ),
        therapistResponse
    );
    await loginClient(
        createRequest(
            clientFixture.email,
            "incorrect-password",
            "Mozilla/5.0 Mobile Safari/604.1"
        ),
        clientResponse
    );

    assert.equal(therapistResponse.statusCode, 401);
    assert.equal(clientResponse.statusCode, 401);
    assert.equal(notifications.length, 0);
});

test("notification delivery failure does not fail a valid login or log personal data", async () => {
    notifications.length = 0;
    const originalConsoleError = console.error;
    const logs = [];
    console.error = (...values) => logs.push(values);
    deliverNotification = async (details) => {
        notifications.push(details);
        throw new Error("synthetic delivery error");
    };
    const response = createResponse();

    try {
        await loginTherapist(
            createRequest(
                therapistFixture.email,
                TEST_PASSWORD,
                "Mozilla/5.0 Chrome/125.0.0.0"
            ),
            response
        );
        await new Promise((resolve) => setImmediate(resolve));
    } finally {
        console.error = originalConsoleError;
        deliverNotification = async (details) => {
            notifications.push(details);
            return { status: "sent" };
        };
    }

    assert.equal(response.statusCode, 200);
    assert.equal(notifications.length, 1);
    assert.equal(logs.length, 1);
    assert.deepEqual(logs[0][1], {
        role: "therapist",
        outcome: "failed"
    });
    assert.doesNotMatch(
        JSON.stringify(logs),
        /therapist@example\.test|synthetic-login-password|synthetic-access-token/
    );
});

test("login notification uses the existing Gmail provider and safe branded content", async () => {
    const expectedEnvironment = {
        NODE_ENV: "test",
        GOOGLE_OAUTH_CLIENT_ID: "synthetic-client-id",
        GOOGLE_OAUTH_CLIENT_SECRET: "synthetic-client-secret",
        GOOGLE_OAUTH_REDIRECT_URI:
            "http://localhost:5000/api/email/google/oauth/callback",
        GMAIL_REFRESH_TOKEN: "synthetic-refresh-token",
        RESEND_API_KEY: "",
        SMTP_HOST: "",
        SMTP_PORT: "",
        SMTP_SECURE: "",
        SMTP_USER: "",
        SMTP_PASS: "",
        EMAIL_FROM: "UNFAZED <sender@example.test>"
    };
    Object.assign(process.env, expectedEnvironment);
    const sentMessages = [];
    googleGmailService.sendGmailEmail = async (message) => {
        sentMessages.push(message);
        return { status: "sent" };
    };

    const result = await originalSendLoginNotificationEmail({
        email: "client@example.test",
        name: "<Client Example>",
        role: "client",
        loginAt: new Date("2026-12-16T07:00:00.000Z"),
        userAgent:
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Chrome/125.0.0.0 Mobile Safari/604.1"
    });

    assert.equal(result.status, "sent");
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].to, "client@example.test");
    assert.equal(sentMessages[0].config.provider, "gmail");
    assert.equal(sentMessages[0].subject, "New login detected – UNFAZED");
    assert.match(sentMessages[0].html, /Client/);
    assert.match(sentMessages[0].html, /December 16, 2026/);
    assert.match(sentMessages[0].html, /UTC/);
    assert.match(sentMessages[0].html, /Mobile/);
    assert.match(sentMessages[0].html, /Google Chrome/);
    assert.match(sentMessages[0].html, /change your UNFAZED password/i);
    assert.match(sentMessages[0].html, /&lt;Client Example&gt;/);
    assert.doesNotMatch(
        sentMessages[0].html,
        /synthetic-login-password|synthetic-access-token|synthetic-refresh-token|synthetic-reset-token/
    );

    const therapistContent = emailService.buildLoginNotificationEmail({
        role: "therapist",
        loginAt: new Date("2026-12-16T07:00:00.000Z"),
        userAgent:
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0 Safari/537.36"
    });
    assert.match(therapistContent.html, /Account role/);
    assert.match(therapistContent.html, /Therapist/);
    assert.match(therapistContent.html, /Desktop/);
});
