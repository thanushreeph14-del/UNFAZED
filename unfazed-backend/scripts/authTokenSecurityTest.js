const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { after, before, beforeEach, test } = require("node:test");
const bcrypt = require("bcryptjs");
const cors = require("cors");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

const TEST_ORIGIN = "http://localhost:5173";
const environmentKeys = [
    "NODE_ENV",
    "JWT_SECRET",
    "AUTH_ACCESS_TOKEN_TTL_SECONDS",
    "AUTH_REFRESH_TOKEN_TTL_DAYS",
    "AUTH_JWT_ISSUER",
    "AUTH_JWT_AUDIENCE",
    "AUTH_COOKIE_SAME_SITE",
    "CORS_ALLOWED_ORIGINS",
    "RATE_LIMIT_REDIS_URL"
];
const previousEnvironment = Object.fromEntries(
    environmentKeys.map((key) => [key, process.env[key]])
);
Object.assign(process.env, {
    NODE_ENV: "test",
    JWT_SECRET: "synthetic-auth-session-test-secret",
    AUTH_ACCESS_TOKEN_TTL_SECONDS: "300",
    AUTH_REFRESH_TOKEN_TTL_DAYS: "30",
    AUTH_JWT_ISSUER: "unfazed-api",
    AUTH_JWT_AUDIENCE: "unfazed-web",
    AUTH_COOKIE_SAME_SITE: "lax",
    CORS_ALLOWED_ORIGINS: TEST_ORIGIN
});

const Therapist = require("../models/Therapist");
const Subscription = require("../models/Subscription");
const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");
const ClientInvitation = require("../models/ClientInvitation");
const Notification = require("../models/Notification");
const AuthSession = require("../models/AuthSession");
const authMiddleware = require("../middleware/authMiddleware");
const clientAuthMiddleware = require("../middleware/clientAuthMiddleware");
const authRoutes = require("../routes/authRoutes");
const clientAuthRoutes = require("../routes/clientAuthRoutes");
const {
    initializeRateLimiters,
    closeRateLimiters
} = require("../middleware/rateLimiters");
const {
    createAuthSession,
    signAccessToken,
    getAuthConfiguration,
    setSessionCookies
} = require("../services/authSessionService");
const emailService = require("../services/emailService");
const originalSendLoginNotificationEmail =
    emailService.sendLoginNotificationEmail;
emailService.sendLoginNotificationEmail = async () => ({ status: "sent" });

const app = express();
app.use(cors({
    origin: (origin, callback) => {
        callback(null, origin === TEST_ORIGIN);
    },
    credentials: true
}));
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/client-auth", clientAuthRoutes);
app.get("/api/protected/therapist", authMiddleware, (req, res) =>
    res.json({ therapistId: req.therapistId.toString() })
);
app.get("/api/protected/client", clientAuthMiddleware, (req, res) =>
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
        "unfazed_auth_session_security_test"
    );
    assert.match(isolatedUri, /^mongodb:\/\/127\.0\.0\.1:/);
    assert.match(isolatedUri, /unfazed_auth_session_security_test/);
    await mongoose.connect(isolatedUri);
    await Promise.all([
        AuthSession.init(),
        Therapist.init(),
        Subscription.init(),
        Client.init(),
        ClientAccount.init(),
        ClientInvitation.init(),
        Notification.init()
    ]);

    await initializeRateLimiters({
        environment: {
            NODE_ENV: "test",
            RATE_LIMIT_WINDOW_MS: "60000",
            RATE_LIMIT_THERAPIST_REGISTER_MAX: "100",
            RATE_LIMIT_THERAPIST_LOGIN_MAX: "100",
            RATE_LIMIT_CLIENT_REGISTER_MAX: "100",
            RATE_LIMIT_CLIENT_LOGIN_MAX: "100"
        }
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
        AuthSession.deleteMany({}),
        Notification.deleteMany({}),
        ClientInvitation.deleteMany({}),
        ClientAccount.deleteMany({}),
        Client.deleteMany({}),
        Subscription.deleteMany({}),
        Therapist.deleteMany({})
    ]);
    therapistFixture = await createTherapist();
    clientFixture = await createClientAccount(therapistFixture);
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
    emailService.sendLoginNotificationEmail =
        originalSendLoginNotificationEmail;
    for (const key of environmentKeys) {
        if (previousEnvironment[key] === undefined) delete process.env[key];
        else process.env[key] = previousEnvironment[key];
    }
});

async function createTherapist() {
    const suffix = new mongoose.Types.ObjectId().toString();
    return Therapist.create({
        name: "Synthetic Therapist",
        email: `therapist-${suffix}@example.test`,
        passwordHash: await bcrypt.hash("synthetic-therapist-password", 4),
        slug: `therapist-${suffix}`
    });
}

async function createClientAccount(therapist) {
    const client = await Client.create({
        therapist: therapist._id,
        name: "Synthetic Client",
        email: `client-${therapist._id}@example.test`
    });
    const accountId = new mongoose.Types.ObjectId();
    const email = `client-${therapist._id}@example.test`;
    await ClientAccount.collection.insertOne({
        _id: accountId,
        client: client._id,
        therapist: therapist._id,
        email,
        passwordHash: await bcrypt.hash("synthetic-client-password", 4),
        isVerified: true,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
    });
    return { client, accountId, email };
}

function parseSetCookies(response) {
    const cookies = {};
    for (const line of response.headers.getSetCookie()) {
        const [pair] = line.split(";");
        const separator = pair.indexOf("=");
        if (separator > 0) {
            cookies[pair.slice(0, separator)] = decodeURIComponent(
                pair.slice(separator + 1)
            );
        }
    }
    return cookies;
}

async function post(path, body, {
    cookies = {},
    csrfToken,
    accessToken,
    origin = TEST_ORIGIN
} = {}) {
    const headers = { Origin: origin };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (Object.keys(cookies).length > 0) {
        headers.Cookie = Object.entries(cookies)
            .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
            .join("; ");
    }
    if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    const response = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    return {
        status: response.status,
        body: await response.json().catch(() => ({})),
        cookies: parseSetCookies(response),
        headers: response.headers
    };
}

async function protectedRequest(path, accessToken) {
    const response = await fetch(`${baseUrl}${path}`, {
        headers: {
            Origin: TEST_ORIGIN,
            Authorization: `Bearer ${accessToken}`
        }
    });
    return { status: response.status, body: await response.json() };
}

async function loginTherapist() {
    const result = await post("/api/auth/login", {
        email: therapistFixture.email,
        password: "synthetic-therapist-password"
    });
    return {
        ...result,
        jar: result.cookies,
        token: result.body.token
    };
}

async function loginClient() {
    const result = await post("/api/client-auth/login", {
        email: clientFixture.email,
        password: "synthetic-client-password"
    });
    return {
        ...result,
        jar: result.cookies,
        token: result.body.token
    };
}

function csrfCookieName(role) {
    return role === "client"
        ? "unfazed_client_csrf"
        : "unfazed_therapist_csrf";
}

function refreshCookieName(role) {
    return role === "client"
        ? "unfazed_client_refresh"
        : "unfazed_therapist_refresh";
}

async function refresh(role, jar, options = {}) {
    return post(
        `/api/${role === "client" ? "client-auth" : "auth"}/refresh`,
        undefined,
        {
            cookies: jar,
            csrfToken: options.csrfToken ||
                jar[csrfCookieName(role)],
            origin: options.origin || TEST_ORIGIN
        }
    );
}

function mergeCookies(previous, next) {
    return { ...previous, ...next };
}

test("therapist registration and login issue short-lived access JWTs and HttpOnly refresh cookies", async () => {
    const suffix = new mongoose.Types.ObjectId().toString();
    const result = await post("/api/auth/register", {
        name: "Registered Therapist",
        email: `registered-${suffix}@example.test`,
        password: "synthetic-registration-password"
    });

    assert.equal(result.status, 201);
    assert.equal(typeof result.body.token, "string");
    assert.equal(result.body.expiresIn, 300);
    assert.equal("refreshToken" in result.body, false);
    assert.equal("refresh" in result.body, false);

    const claims = jwt.verify(result.body.token, process.env.JWT_SECRET, {
        issuer: "unfazed-api",
        audience: "unfazed-web"
    });
    assert.equal(claims.role, "therapist");
    assert.equal(claims.tokenUse, "access");
    assert.equal(claims.exp - claims.iat, 300);
    const refreshCookie = result.headers.getSetCookie().find(
        (cookie) => cookie.startsWith("unfazed_therapist_refresh=")
    );
    assert.match(refreshCookie, /HttpOnly/);
    assert.match(refreshCookie, /SameSite=lax/i);
    assert.equal((await protectedRequest(
        "/api/protected/therapist",
        result.body.token
    )).status, 200);

    const login = await post("/api/auth/login", {
        email: therapistFixture.email,
        password: "synthetic-therapist-password"
    });
    assert.equal(login.status, 200);
    assert.equal(login.body.role, undefined);
    assert.equal(
        (await protectedRequest("/api/protected/therapist", login.body.token))
            .status,
        200
    );
});

test("therapist registration omits unset Razorpay IDs and permits multiple accounts", async () => {
    const registrations = await Promise.all(
        [
            ["first", "First"],
            ["second", "Second"]
        ].map(([suffix, name]) =>
            post("/api/auth/register", {
                name: `Synthetic ${name} Therapist`,
                email: `new-${suffix}-${new mongoose.Types.ObjectId()}@example.test`,
                password: "synthetic-registration-password"
            })
        )
    );

    assert.deepEqual(
        registrations.map((registration) => registration.status),
        [201, 201]
    );

    for (const registration of registrations) {
        const subscription = await mongoose.connection.db
            .collection("subscriptions")
            .findOne({
                therapist: new mongoose.Types.ObjectId(
                    registration.body.therapist.id
                )
            });
        assert.ok(subscription);
        assert.equal(
            Object.prototype.hasOwnProperty.call(
                subscription,
                "razorpaySubscriptionId"
            ),
            false
        );
    }

    const razorpayIndex = (await Subscription.collection.indexes()).find(
        (index) => index.name === "razorpaySubscriptionId_1"
    );
    assert.equal(razorpayIndex.unique, true);
    assert.equal(razorpayIndex.sparse, true);
});

test("duplicate therapist email registration returns a clear message", async () => {
    const duplicate = await post("/api/auth/register", {
        name: "Another Synthetic Therapist",
        email: therapistFixture.email,
        password: "synthetic-registration-password"
    });

    assert.equal(duplicate.status, 409);
    assert.match(duplicate.body.message, /email is already registered/i);
    assert.match(duplicate.body.message, /log in|different email/i);
});

test("client registration and login preserve client identity and issue a separate client session", async () => {
    await ClientAccount.deleteOne({ _id: clientFixture.accountId });
    const invitationToken = crypto.randomBytes(32).toString("hex");
    await ClientInvitation.create({
        therapist: therapistFixture._id,
        client: clientFixture.client._id,
        email: clientFixture.email,
        tokenHash: crypto.createHash("sha256")
            .update(invitationToken)
            .digest("hex"),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000)
    });

    const registration = await post("/api/client-auth/register", {
        token: invitationToken,
        password: "synthetic-registered-client-password"
    });
    assert.equal(registration.status, 201);

    const login = await post("/api/client-auth/login", {
        email: clientFixture.email,
        password: "synthetic-registered-client-password"
    });
    assert.equal(login.status, 200);
    const claims = jwt.verify(login.body.token, process.env.JWT_SECRET, {
        issuer: "unfazed-api",
        audience: "unfazed-web"
    });
    assert.equal(claims.role, "client");
    const registeredAccount = await ClientAccount.findOne({
        client: clientFixture.client._id
    });
    assert.equal(
        claims.clientAccountId,
        registeredAccount._id.toString()
    );
    assert.equal("refreshToken" in login.body, false);
    assert.equal(
        (await protectedRequest("/api/protected/client", login.body.token))
            .status,
        200
    );
});

test("therapist and client access tokens are not accepted by the other role", async () => {
    const therapist = await loginTherapist();
    const client = await loginClient();
    assert.equal(
        (await protectedRequest("/api/protected/client", therapist.token))
            .status,
        403
    );
    assert.equal(
        (await protectedRequest("/api/protected/therapist", client.token))
            .status,
        403
    );
});

test("client refresh rotates its client-only session", async () => {
    const login = await loginClient();
    const rotated = await refresh("client", login.jar);
    assert.equal(rotated.status, 200);
    assert.equal(rotated.body.role, "client");
    assert.notEqual(
        rotated.cookies[refreshCookieName("client")],
        login.jar[refreshCookieName("client")]
    );
    assert.equal(
        (await protectedRequest("/api/protected/client", rotated.body.token))
            .status,
        200
    );
});

test("expired access tokens are rejected even with a live session", async () => {
    const session = await createAuthSession({
        role: "therapist",
        accountId: therapistFixture._id
    });
    const expiredToken = jwt.sign({
        role: "therapist",
        sid: session.session._id.toString(),
        tokenUse: "access",
        id: therapistFixture._id.toString()
    }, process.env.JWT_SECRET, {
        algorithm: "HS256",
        expiresIn: -1,
        issuer: "unfazed-api",
        audience: "unfazed-web",
        subject: therapistFixture._id.toString()
    });
    assert.equal(
        (await protectedRequest("/api/protected/therapist", expiredToken))
            .status,
        401
    );
});

test("access tokens with an untrusted issuer or audience are rejected", async () => {
    const session = await createAuthSession({
        role: "therapist",
        accountId: therapistFixture._id
    });
    const claims = {
        role: "therapist",
        sid: session.session._id.toString(),
        tokenUse: "access",
        id: therapistFixture._id.toString()
    };
    const wrongIssuer = jwt.sign(claims, process.env.JWT_SECRET, {
        expiresIn: 300,
        issuer: "attacker",
        audience: "unfazed-web",
        subject: therapistFixture._id.toString()
    });
    const wrongAudience = jwt.sign(claims, process.env.JWT_SECRET, {
        expiresIn: 300,
        issuer: "unfazed-api",
        audience: "other-app",
        subject: therapistFixture._id.toString()
    });
    assert.equal(
        (await protectedRequest("/api/protected/therapist", wrongIssuer)).status,
        401
    );
    assert.equal(
        (await protectedRequest("/api/protected/therapist", wrongAudience)).status,
        401
    );
});

test("CSRF bootstrap enables page reload restoration and refresh rotates its cookie", async () => {
    const login = await loginTherapist();
    const bootstrap = await post(
        "/api/auth/csrf",
        undefined,
        { cookies: login.jar }
    );
    assert.equal(bootstrap.status, 200);
    assert.equal(typeof bootstrap.body.csrfToken, "string");
    const jarWithCsrf = mergeCookies(login.jar, bootstrap.cookies);
    const rotated = await refresh("therapist", jarWithCsrf, {
        csrfToken: bootstrap.body.csrfToken
    });

    assert.equal(rotated.status, 200);
    assert.equal(typeof rotated.body.token, "string");
    assert.equal(rotated.body.expiresIn, 300);
    assert.equal("refreshToken" in rotated.body, false);
    assert.notEqual(
        rotated.cookies[refreshCookieName("therapist")],
        login.jar[refreshCookieName("therapist")]
    );
    assert.equal(
        (await protectedRequest("/api/protected/therapist", rotated.body.token))
            .status,
        200
    );
});

test("reuse of a rotated refresh token revokes that session", async () => {
    const login = await loginTherapist();
    const rotated = await refresh("therapist", login.jar);
    assert.equal(rotated.status, 200);

    const replay = await refresh("therapist", login.jar);
    assert.equal(replay.status, 401);
    assert.equal(
        (await protectedRequest("/api/protected/therapist", rotated.body.token))
            .status,
        401
    );
});

test("invalid refresh tokens are rejected without revoking the current valid token", async () => {
    const login = await loginTherapist();
    const forgedJar = {
        ...login.jar,
        [refreshCookieName("therapist")]:
            `${login.jar[refreshCookieName("therapist")].split(".")[0]}.` +
            crypto.randomBytes(32).toString("base64url")
    };
    assert.equal((await refresh("therapist", forgedJar)).status, 401);
    const validRefresh = await refresh("therapist", login.jar);
    assert.equal(validRefresh.status, 200);
});

test("logout revokes the current session and its access token", async () => {
    const login = await loginTherapist();
    const logout = await post("/api/auth/logout", undefined, {
        cookies: login.jar,
        csrfToken: login.jar[csrfCookieName("therapist")]
    });
    assert.equal(logout.status, 200);
    assert.equal(
        (await protectedRequest("/api/protected/therapist", login.token)).status,
        401
    );
    assert.equal(
        (await refresh("therapist", login.jar)).status,
        401
    );
});

test("logout-all revokes all sessions for the authenticated account", async () => {
    const login = await loginTherapist();
    const second = await createAuthSession({
        role: "therapist",
        accountId: therapistFixture._id
    });
    const secondToken = signAccessToken(second.session).token;
    const logoutAll = await post("/api/auth/logout-all", undefined, {
        cookies: login.jar,
        csrfToken: login.jar[csrfCookieName("therapist")],
        accessToken: login.token
    });
    assert.equal(logoutAll.status, 200);
    assert.equal(
        (await protectedRequest("/api/protected/therapist", login.token)).status,
        401
    );
    assert.equal(
        (await protectedRequest("/api/protected/therapist", secondToken)).status,
        401
    );
});

test("cookie-authenticated endpoints enforce origin and CSRF validation", async () => {
    const login = await loginTherapist();
    assert.equal(
        (await refresh("therapist", login.jar, { origin: "https://evil.test" }))
            .status,
        403
    );
    assert.equal(
        (await post("/api/auth/refresh", undefined, {
            cookies: login.jar,
            origin: TEST_ORIGIN
        })).status,
        403
    );
    assert.equal(
        (await refresh("therapist", login.jar, {
            csrfToken: "A".repeat(43)
        })).status,
        403
    );
});

test("CORS enables credentials only for the configured application origin", async () => {
    const allowed = await fetch(`${baseUrl}/api/auth/refresh`, {
        method: "OPTIONS",
        headers: {
            Origin: TEST_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "x-csrf-token"
        }
    });
    assert.equal(allowed.headers.get("access-control-allow-origin"), TEST_ORIGIN);
    assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");

    const denied = await fetch(`${baseUrl}/api/auth/refresh`, {
        method: "OPTIONS",
        headers: {
            Origin: "https://untrusted.example",
            "Access-Control-Request-Method": "POST"
        }
    });
    assert.equal(denied.headers.get("access-control-allow-origin"), null);
});

test("concurrent refreshes cannot both rotate and reuse revokes the session", async () => {
    const login = await loginTherapist();
    const attempts = await Promise.all([
        refresh("therapist", login.jar),
        refresh("therapist", login.jar)
    ]);
    assert.deepEqual(
        attempts.map((attempt) => attempt.status).sort(),
        [200, 401]
    );
    const success = attempts.find((attempt) => attempt.status === 200);
    assert.equal(
        (await protectedRequest("/api/protected/therapist", success.body.token))
            .status,
        401
    );
});

test("refresh cookies are Secure in production and SameSite=None is secure", () => {
    assert.equal(
        getAuthConfiguration({
            NODE_ENV: "production",
            AUTH_COOKIE_SAME_SITE: "lax"
        }).secure,
        true
    );
    assert.equal(
        getAuthConfiguration({
            NODE_ENV: "development",
            AUTH_COOKIE_SAME_SITE: "none"
        }).secure,
        true
    );
    assert.throws(() => getAuthConfiguration({
        AUTH_ACCESS_TOKEN_TTL_SECONDS: "86400"
    }), /AUTH_ACCESS_TOKEN_TTL_SECONDS/);

    const originalNodeEnvironment = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    const headers = {};
    const fakeResponse = {
        getHeader(name) {
            return headers[name];
        },
        setHeader(name, value) {
            headers[name] = value;
        }
    };
    try {
        setSessionCookies(
            fakeResponse,
            "therapist",
            "synthetic-refresh-token",
            new Date(Date.now() + 60_000),
            "A".repeat(43)
        );
        assert.ok(headers["Set-Cookie"].every((cookie) =>
            cookie.includes("Secure")
        ));
    } finally {
        process.env.NODE_ENV = originalNodeEnvironment;
    }
});
