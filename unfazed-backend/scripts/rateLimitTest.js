const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Therapist = require("../models/Therapist");
const Subscription = require("../models/Subscription");
const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");
const ClientInvitation = require("../models/ClientInvitation");
const Enquiry = require("../models/Enquiry");
const AuthSession = require("../models/AuthSession");
const notificationService = require("../services/notificationService");
const {
    initializeRateLimiters,
    closeRateLimiters
} = require("../middleware/rateLimiters");
const { getTrustedProxyAddresses } = require("../config/proxyTrust");

const originalMethods = {
    therapistFindOne: Therapist.findOne,
    therapistExists: Therapist.exists,
    therapistCreate: Therapist.create,
    subscriptionCreate: Subscription.create,
    clientExists: Client.exists,
    clientAccountFindOne: ClientAccount.findOne,
    clientAccountCreate: ClientAccount.create,
    invitationFindOne: ClientInvitation.findOne,
    invitationFindOneAndUpdate: ClientInvitation.findOneAndUpdate,
    enquiryCreate: Enquiry.create,
    bcryptHash: bcrypt.hash,
    bcryptCompare: bcrypt.compare,
    notifyInvitationAccepted: notificationService.notifyInvitationAccepted,
    authSessionCreate: AuthSession.create
};

const therapistId = new mongoose.Types.ObjectId();
const clientId = new mongoose.Types.ObjectId();
const clientAccountId = new mongoose.Types.ObjectId();
const invitationId = new mongoose.Types.ObjectId();
const therapist = {
    _id: therapistId,
    name: "Synthetic Therapist",
    email: "login@example.test",
    slug: "synthetic-therapist",
    passwordHash: "synthetic-therapist-password-hash"
};
const account = {
    _id: clientAccountId,
    client: clientId,
    therapist: therapistId,
    email: "client@example.test",
    passwordHash: "synthetic-client-password-hash",
    isActive: true
};
const invitation = {
    _id: invitationId,
    client: clientId,
    therapist: therapistId,
    email: "client@example.test",
    status: "accepted",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000)
};

const state = {
    therapistLoginFound: false,
    therapistPasswordMatches: false,
    clientLoginFound: false,
    clientPasswordMatches: false,
    activeClient: true,
    clientAlreadyRegistered: false
};

const testEnvironment = {
    NODE_ENV: "test",
    RATE_LIMIT_WINDOW_MS: "250",
    RATE_LIMIT_THERAPIST_REGISTER_MAX: "2",
    RATE_LIMIT_THERAPIST_LOGIN_MAX: "2",
    RATE_LIMIT_CLIENT_REGISTER_MAX: "2",
    RATE_LIMIT_CLIENT_LOGIN_MAX: "2",
    RATE_LIMIT_THERAPIST_PASSWORD_RESET_REQUEST_MAX: "2",
    RATE_LIMIT_THERAPIST_PASSWORD_RESET_SUBMIT_MAX: "2",
    RATE_LIMIT_CLIENT_PASSWORD_RESET_REQUEST_MAX: "2",
    RATE_LIMIT_CLIENT_PASSWORD_RESET_SUBMIT_MAX: "2",
    RATE_LIMIT_PUBLIC_ENQUIRY_MAX: "2",
    RATE_LIMIT_INVITATION_VERIFY_MAX: "2"
};

const originalJwtSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = "synthetic-rate-limit-jwt-secret";
AuthSession.create = async (sessionData) => ({
    _id: new mongoose.Types.ObjectId(),
    ...sessionData
});

notificationService.notifyInvitationAccepted = async () => null;

Therapist.findOne = (filter) => {
    if (filter.slug) return {
        select: async () => therapist
    };
    if (filter.email === "new-therapist@example.test") {
        return Promise.resolve(null);
    }
    if (filter.email === "existing-therapist@example.test") {
        return Promise.resolve(therapist);
    }
    return {
        select: async () => state.therapistLoginFound
            ? therapist
            : null
    };
};
Therapist.exists = async () => null;
Therapist.create = async (input) => ({
    ...therapist,
    ...input,
    _id: new mongoose.Types.ObjectId()
});
Subscription.create = async () => ({});
Client.exists = async () => state.activeClient ? { _id: clientId } : null;
ClientAccount.findOne = (filter) => {
    if (!filter.email) {
        return Promise.resolve(
            state.clientAlreadyRegistered ? account : null
        );
    }
    return {
        select: async () => state.clientLoginFound ? account : null
    };
};
ClientAccount.create = async () => ({
    _id: clientAccountId,
    client: clientId,
    therapist: therapistId,
    email: account.email
});
ClientInvitation.findOne = () => ({
    select: async () => ({
        ...invitation,
        status: "pending"
    })
});
ClientInvitation.findOneAndUpdate = async () => invitation;
Enquiry.create = async () => ({ _id: new mongoose.Types.ObjectId() });
bcrypt.hash = async () => "synthetic-therapist-password-hash";
bcrypt.compare = async (_password, passwordHash) => {
    if (passwordHash === therapist.passwordHash) {
        return state.therapistPasswordMatches;
    }
    return state.clientPasswordMatches;
};

const authRoutes = require("../routes/authRoutes");
const clientAuthRoutes = require("../routes/clientAuthRoutes");
const enquiryRoutes = require("../routes/enquiryRoutes");
const clientInvitationRoutes = require("../routes/clientInvitationRoutes");

const app = express();
app.set("trust proxy", getTrustedProxyAddresses({}));
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/client-auth", clientAuthRoutes);
app.use("/api/enquiries", enquiryRoutes);
app.use("/api/client-invitations", clientInvitationRoutes);
app.get("/test-proxy-ip", (req, res) => res.json({ ip: req.ip }));

const server = app.listen(0, "127.0.0.1");
let baseUrl;

before(async () => {
    await new Promise((resolve, reject) => {
        server.once("listening", resolve);
        server.once("error", reject);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(async () => {
    state.therapistLoginFound = false;
    state.therapistPasswordMatches = false;
    state.clientLoginFound = false;
    state.clientPasswordMatches = false;
    state.activeClient = true;
    state.clientAlreadyRegistered = false;
    await initializeRateLimiters({
        environment: testEnvironment,
        logger: { warn() {}, error() {} }
    });
});

after(async () => {
    await closeRateLimiters();
    await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
    });

    Therapist.findOne = originalMethods.therapistFindOne;
    Therapist.exists = originalMethods.therapistExists;
    Therapist.create = originalMethods.therapistCreate;
    Subscription.create = originalMethods.subscriptionCreate;
    Client.exists = originalMethods.clientExists;
    ClientAccount.findOne = originalMethods.clientAccountFindOne;
    ClientAccount.create = originalMethods.clientAccountCreate;
    ClientInvitation.findOne = originalMethods.invitationFindOne;
    ClientInvitation.findOneAndUpdate =
        originalMethods.invitationFindOneAndUpdate;
    Enquiry.create = originalMethods.enquiryCreate;
    bcrypt.hash = originalMethods.bcryptHash;
    bcrypt.compare = originalMethods.bcryptCompare;
    notificationService.notifyInvitationAccepted =
        originalMethods.notifyInvitationAccepted;
    AuthSession.create = originalMethods.authSessionCreate;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
});

async function post(path, body, headers = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: {
            "content-type": "application/json",
            origin: "http://localhost:5173",
            ...headers
        },
        body: JSON.stringify(body)
    });
    return {
        status: response.status,
        headers: response.headers,
        body: await response.json()
    };
}

async function delay(milliseconds) {
    await new Promise((resolve) => setTimeout(resolve, milliseconds));
}

test("therapist login is limited, resets, and keeps credential errors generic", async () => {
    const wrongPassword = await post("/api/auth/login", {
        email: "login@example.test",
        password: "wrong-password"
    });
    state.therapistLoginFound = true;
    const unknownAccount = await post("/api/auth/login", {
        email: "unknown@example.test",
        password: "wrong-password"
    });

    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownAccount.status, 401);
    assert.equal(
        wrongPassword.body.message,
        unknownAccount.body.message
    );

    const limited = await post("/api/auth/login", {
        email: "login@example.test",
        password: "wrong-password"
    }, { "x-forwarded-for": "198.51.100.9" });
    assert.equal(limited.status, 429);
    assert.match(limited.body.message, /Too many login attempts/);
    assert.ok(limited.headers.has("ratelimit"));
    assert.equal(limited.headers.has("x-ratelimit-limit"), false);

    await delay(350);
    const afterReset = await post("/api/auth/login", {
        email: "unknown@example.test",
        password: "wrong-password"
    });
    assert.equal(afterReset.status, 401);
});

test("client login has its own strict limit and generic credential errors", async () => {
    const unknownAccount = await post("/api/client-auth/login", {
        email: "unknown@example.test",
        password: "wrong-password"
    });
    state.clientLoginFound = true;
    const wrongPassword = await post("/api/client-auth/login", {
        email: account.email,
        password: "wrong-password"
    });
    assert.equal(unknownAccount.status, 401);
    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownAccount.body.message, wrongPassword.body.message);

    const limited = await post("/api/client-auth/login", {
        email: account.email,
        password: "wrong-password"
    });
    assert.equal(limited.status, 429);
});

test("therapist registration is limited independently", async () => {
    const first = await post("/api/auth/register", {});
    const second = await post("/api/auth/register", {});
    const limited = await post("/api/auth/register", {});

    assert.equal(first.status, 400);
    assert.equal(second.status, 400);
    assert.equal(limited.status, 429);
});

test("client registration is limited independently", async () => {
    const first = await post("/api/client-auth/register", {});
    const second = await post("/api/client-auth/register", {});
    const limited = await post("/api/client-auth/register", {});

    assert.equal(first.status, 400);
    assert.equal(second.status, 400);
    assert.equal(limited.status, 429);
});

test("therapist and client password recovery requests and submissions have independent limits", async () => {
    const therapistRequest = "/api/auth/forgot-password";
    const therapistSubmit = "/api/auth/reset-password";
    const clientRequest = "/api/client-auth/forgot-password";
    const clientSubmit = "/api/client-auth/reset-password";

    for (let attempt = 0; attempt < 2; attempt += 1) {
        assert.equal((await post(therapistRequest, {
            email: "private@example.test"
        })).status, 202);
    }
    const limitedRequest = await post(therapistRequest, {
        email: "private@example.test"
    });
    assert.equal(limitedRequest.status, 429);
    assert.match(limitedRequest.body.message, /password recovery requests/i);
    assert.ok(limitedRequest.headers.has("ratelimit"));

    assert.equal((await post(therapistSubmit, {
        token: "invalid-token",
        password: "synthetic-password"
    })).status, 400);
    assert.equal((await post(therapistSubmit, {
        token: "invalid-token",
        password: "synthetic-password"
    })).status, 400);
    assert.equal((await post(therapistSubmit, {
        token: "invalid-token",
        password: "synthetic-password"
    })).status, 429);

    assert.equal((await post(clientRequest, {
        email: "private@example.test"
    })).status, 202);
    assert.equal((await post(clientSubmit, {
        token: "invalid-token",
        password: "synthetic-password"
    })).status, 400);
});

test("public enquiry submission is limited independently", async () => {
    const path = "/api/enquiries/synthetic-therapist";
    const first = await post(path, {});
    const second = await post(path, {});
    const limited = await post(path, {});

    assert.equal(first.status, 400);
    assert.equal(second.status, 400);
    assert.equal(limited.status, 429);
    assert.match(limited.body.message, /Too many enquiry submissions/);
});

test("public invitation verification has an independent limit", async () => {
    const path = "/api/client-invitations/verify/not-a-valid-token";
    assert.equal((await fetch(`${baseUrl}${path}`)).status, 400);
    assert.equal((await fetch(`${baseUrl}${path}`)).status, 400);
    assert.equal((await fetch(`${baseUrl}${path}`)).status, 429);
});

test("a limited login category does not block registration or other application routes", async () => {
    await post("/api/auth/login", {});
    await post("/api/auth/login", {});
    assert.equal((await post("/api/auth/login", {})).status, 429);

    assert.equal((await post("/api/auth/register", {})).status, 400);
    const proxyResponse = await fetch(`${baseUrl}/test-proxy-ip`, {
        headers: { "x-forwarded-for": "203.0.113.42" }
    });
    assert.equal((await proxyResponse.json()).ip, "127.0.0.1");
    assert.equal(getTrustedProxyAddresses({}), false);
    assert.deepEqual(
        getTrustedProxyAddresses({
            TRUSTED_PROXY_IPS: "10.0.0.0/8, 192.0.2.10"
        }),
        ["10.0.0.0/8", "192.0.2.10"]
    );
    assert.throws(
        () => getTrustedProxyAddresses({ TRUSTED_PROXY_IPS: "*" }),
        /explicit proxy/
    );
});

test("valid therapist/client registration, login, and enquiry flows still succeed", async () => {
    const therapistRegistration = await post("/api/auth/register", {
        name: "New Synthetic Therapist",
        email: "new-therapist@example.test",
        password: "synthetic-password"
    });
    assert.equal(therapistRegistration.status, 201);
    assert.ok(therapistRegistration.body.token);
    const duplicateTherapist = await post("/api/auth/register", {
        name: "Synthetic Duplicate",
        email: "existing-therapist@example.test",
        password: "synthetic-password"
    });
    assert.equal(duplicateTherapist.status, 409);
    assert.doesNotMatch(duplicateTherapist.body.message, /email|already registered/i);

    state.therapistLoginFound = true;
    state.therapistPasswordMatches = true;
    const therapistLogin = await post("/api/auth/login", {
        email: "login@example.test",
        password: "synthetic-password"
    });
    assert.equal(therapistLogin.status, 200);
    assert.ok(therapistLogin.body.token);

    const clientRegistration = await post("/api/client-auth/register", {
        token: "a".repeat(64),
        password: "synthetic-password"
    });
    assert.equal(clientRegistration.status, 201);
    state.clientAlreadyRegistered = true;
    const duplicateClient = await post("/api/client-auth/register", {
        token: "a".repeat(64),
        password: "synthetic-password"
    });
    assert.equal(duplicateClient.status, 409);
    assert.doesNotMatch(duplicateClient.body.message, /account already exists/i);

    state.clientLoginFound = true;
    state.clientPasswordMatches = true;
    const clientLogin = await post("/api/client-auth/login", {
        email: account.email,
        password: "synthetic-password"
    });
    assert.equal(clientLogin.status, 200);
    assert.ok(clientLogin.body.token);

    const enquiry = await post("/api/enquiries/synthetic-therapist", {
        clientName: "Synthetic Client",
        clientEmail: "client@example.test",
        subject: "Synthetic subject",
        message: "Synthetic enquiry"
    });
    assert.equal(enquiry.status, 201);
    assert.match(enquiry.body.message, /submitted successfully/);
});

test("authentication and public enquiry errors do not log submitted personal data", async () => {
    const originalTherapistFindOne = Therapist.findOne;
    const originalClientAccountFindOne = ClientAccount.findOne;
    const logs = [];
    const originalConsoleError = console.error;
    console.error = (...values) => logs.push(values);

    try {
        Therapist.findOne = () => {
            throw new Error("synthetic-email-and-password-value");
        };
        ClientAccount.findOne = () => {
            throw new Error("synthetic-client-email-and-password-value");
        };

        assert.equal(
            (await post("/api/auth/login", {
                email: "private@example.test",
                password: "synthetic-password"
            })).status,
            500
        );
        assert.equal(
            (await post("/api/client-auth/login", {
                email: "private@example.test",
                password: "synthetic-password"
            })).status,
            500
        );
        assert.equal(
            (await post("/api/enquiries/synthetic-therapist", {
                clientName: "Private Client",
                clientEmail: "private@example.test",
                subject: "Private subject",
                message: "Private enquiry"
            })).status,
            500
        );

        const serializedLogs = JSON.stringify(logs);
        assert.doesNotMatch(serializedLogs, /synthetic-email-and-password-value/);
        assert.doesNotMatch(serializedLogs, /synthetic-client-email-and-password-value/);
        assert.doesNotMatch(serializedLogs, /private@example\.test/);
    } finally {
        Therapist.findOne = originalTherapistFindOne;
        ClientAccount.findOne = originalClientAccountFindOne;
        console.error = originalConsoleError;
    }
});

test("production Redis startup failure does not fall back to memory", async () => {
    let destroyed = false;
    await assert.rejects(
        initializeRateLimiters({
            environment: {
                NODE_ENV: "production",
                RATE_LIMIT_REDIS_URL: "redis://redis.invalid:6379"
            },
            clientFactory: () => ({
                on() {},
                async connect() {
                    throw new Error("synthetic connection failure");
                },
                destroy() {
                    destroyed = true;
                }
            }),
            logger: { warn() {}, error() {} }
        }),
        /Redis-backed rate limiting could not be initialized/
    );
    assert.equal(destroyed, true);

    const response = await post("/api/auth/login", {
        email: "unknown@example.test",
        password: "wrong-password"
    });
    assert.equal(response.status, 503);
});

test("production Redis command failures reject requests with 503", async () => {
    await initializeRateLimiters({
        environment: {
            ...testEnvironment,
            NODE_ENV: "production",
            RATE_LIMIT_REDIS_URL: "redis://redis.example.test:6379"
        },
        clientFactory: () => ({
            isOpen: true,
            on() {},
            async connect() {},
            async sendCommand() {
                throw new Error("synthetic Redis outage");
            },
            async quit() {}
        }),
        logger: { warn() {}, error() {} }
    });

    const originalConsoleError = console.error;
    const logs = [];
    console.error = (...values) => logs.push(values);
    try {
        const response = await post("/api/auth/login", {
            email: "unknown@example.test",
            password: "wrong-password"
        });
        assert.equal(response.status, 503);
        assert.doesNotMatch(JSON.stringify(logs), /synthetic Redis outage/);
        assert.doesNotMatch(JSON.stringify(logs), /redis\.example\.test/);
    } finally {
        console.error = originalConsoleError;
        await closeRateLimiters();
    }
});

test("production requires Redis configuration before serving requests", async () => {
    await assert.rejects(
        initializeRateLimiters({
            environment: { NODE_ENV: "production" },
            logger: { warn() {}, error() {} }
        }),
        /RATE_LIMIT_REDIS_URL is required/
    );
});

test("development may fall back to memory when configured Redis is unavailable", async () => {
    const result = await initializeRateLimiters({
        environment: {
            ...testEnvironment,
            NODE_ENV: "development",
            RATE_LIMIT_REDIS_URL: "redis://redis.invalid:6379"
        },
        clientFactory: () => ({
            on() {},
            async connect() {
                throw new Error("synthetic connection failure");
            },
            destroy() {}
        }),
        logger: { warn() {}, error() {} }
    });

    assert.deepEqual(result, { store: "memory" });
    assert.equal(
        (await post("/api/auth/login", {
            email: "unknown@example.test",
            password: "wrong-password"
        })).status,
        401
    );
});
