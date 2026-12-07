const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const express = require("express");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

const TEST_ORIGIN = "http://localhost:5173";
const environmentKeys = [
    "NODE_ENV",
    "JWT_SECRET",
    "AUTH_JWT_ISSUER",
    "AUTH_JWT_AUDIENCE",
    "CORS_ALLOWED_ORIGINS"
];
const previousEnvironment = Object.fromEntries(
    environmentKeys.map((key) => [key, process.env[key]])
);
Object.assign(process.env, {
    NODE_ENV: "test",
    JWT_SECRET: "synthetic-public-discovery-test-secret",
    AUTH_JWT_ISSUER: "unfazed-api",
    AUTH_JWT_AUDIENCE: "unfazed-web",
    CORS_ALLOWED_ORIGINS: TEST_ORIGIN
});

const Therapist = require("../models/Therapist");
const Enquiry = require("../models/Enquiry");
const AuthSession = require("../models/AuthSession");
const ClientInvitation = require("../models/ClientInvitation");
const therapistRoutes = require("../routes/therapistRoutes");
const enquiryRoutes = require("../routes/enquiryRoutes");
const clientInvitationRoutes = require("../routes/clientInvitationRoutes");
const {
    closeRateLimiters,
    initializeRateLimiters
} = require("../middleware/rateLimiters");
const {
    createAuthSession,
    signAccessToken
} = require("../services/authSessionService");

const app = express();
app.use(express.json());
app.use("/api/therapists", therapistRoutes);
app.use("/api/enquiries", enquiryRoutes);
app.use("/api/client-invitations", clientInvitationRoutes);

let replicaSet;
let server;
let baseUrl;

before(async () => {
    replicaSet = await MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    const isolatedUri = replicaSet.getUri("unfazed_public_discovery_test");
    assert.match(isolatedUri, /^mongodb:\/\/127\.0\.0\.1:/);
    assert.match(isolatedUri, /unfazed_public_discovery_test/);
    await mongoose.connect(isolatedUri);
    await Promise.all([
        Therapist.init(),
        Enquiry.init(),
        AuthSession.init(),
        ClientInvitation.init()
    ]);
    await initializeRateLimiters({
        environment: {
            NODE_ENV: "test",
            RATE_LIMIT_WINDOW_MS: "60000",
            RATE_LIMIT_PUBLIC_ENQUIRY_MAX: "100"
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
        Enquiry.deleteMany({}),
        AuthSession.deleteMany({}),
        ClientInvitation.deleteMany({}),
        Therapist.deleteMany({})
    ]);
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
    for (const [key, value] of Object.entries(previousEnvironment)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
});

async function createTherapist(name, overrides = {}) {
    const suffix = new mongoose.Types.ObjectId().toString();
    return Therapist.create({
        name,
        email: `${suffix}@example.test`,
        passwordHash: "synthetic-password-hash",
        slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${suffix}`,
        ...overrides
    });
}

async function accessToken(therapist) {
    const created = await createAuthSession({
        role: "therapist",
        accountId: therapist._id
    });
    return signAccessToken(created.session).token;
}

async function request(
    path,
    { method = "GET", body, token, origin = TEST_ORIGIN } = {}
) {
    const headers = {};
    if (body !== undefined) {
        headers["content-type"] = "application/json";
        headers.origin = origin;
    }
    if (token) headers.authorization = `Bearer ${token}`;

    const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    return {
        status: response.status,
        body: await response.json()
    };
}

const validEnquiry = {
    clientName: "Synthetic Visitor",
    clientEmail: "visitor@example.test",
    clientPhone: "+1 555 123 4567",
    subject: "Initial consultation",
    message: "I would like to learn about your availability."
};

test("directory automatically returns every published active profile with public fields", async () => {
    const listed = await createTherapist("Public Therapist", {
        isPublished: true,
        profileImage: "https://images.example.test/profile.jpg",
        publicEmail: "public@example.test",
        publicPhone: "+1 555 555 0100",
        bio: "A public professional biography.",
        specializations: ["Anxiety"],
        languages: ["English"]
    });
    await createTherapist("Unpublished Therapist", {
        isPublished: false
    });
    await createTherapist("Inactive Therapist", {
        isPublished: true,
        isActive: false
    });

    const legacyId = new mongoose.Types.ObjectId();
    await Therapist.collection.insertOne({
        _id: legacyId,
        name: "Legacy Active Therapist",
        email: `${legacyId}@example.test`,
        passwordHash: "synthetic-password-hash",
        slug: `legacy-${legacyId}`,
        isPublished: true,
        specializations: ["Anxiety"],
        languages: ["English"]
    });

    const directory = await request("/api/therapists/public");
    assert.equal(directory.status, 200);
    assert.deepEqual(
        directory.body.therapists.map((item) => item.name),
        ["Legacy Active Therapist", "Public Therapist"]
    );
    assert.deepEqual(
        Object.keys(directory.body.therapists.find(
            (item) => item.slug === listed.slug
        )).sort(),
        [
            "bio",
            "languages",
            "name",
            "profileImage",
            "publicEmail",
            "publicPhone",
            "slug",
            "specializations"
        ].sort()
    );
    assert.doesNotMatch(
        JSON.stringify(directory.body),
        /passwordHash|notificationPreferences|@example\.test.*Therapist/
    );

});

test("public profile endpoint hides unpublished and inactive accounts", async () => {
    const visible = await createTherapist("Visible Therapist", {
        isPublished: true,
        publicEmail: "contact@example.test"
    });
    const hidden = await createTherapist("Hidden Therapist", {
        isPublished: false
    });
    const inactive = await createTherapist("Inactive Therapist", {
        isPublished: true,
        isActive: false
    });

    const response = await request(
        `/api/therapists/public/${encodeURIComponent(visible.slug)}`
    );
    assert.equal(response.status, 200);
    assert.equal(response.body.therapist.name, visible.name);
    assert.equal(response.body.therapist.publicEmail, "contact@example.test");
    assert.equal(response.body.therapist.email, undefined);
    assert.equal(response.body.therapist._id, undefined);
    assert.equal(response.body.therapist.passwordHash, undefined);

    const hiddenResponse = await request(
        `/api/therapists/public/${encodeURIComponent(hidden.slug)}`
    );
    assert.equal(hiddenResponse.status, 404);
    const inactiveResponse = await request(
        `/api/therapists/public/${encodeURIComponent(inactive.slug)}`
    );
    assert.equal(inactiveResponse.status, 404);
});

test("therapist can explicitly publish a profile from the authenticated profile API", async () => {
    const therapist = await createTherapist("New Therapist");
    const token = await accessToken(therapist);

    const update = await request("/api/therapists/me", {
        method: "PUT",
        token,
        body: {
            isPublished: true,
            bio: "A public bio.",
            publicEmail: "contact@example.test"
        }
    });
    assert.equal(update.status, 200);
    assert.equal(update.body.therapist.isPublished, true);

    const profile = await request(
        `/api/therapists/public/${encodeURIComponent(therapist.slug)}`
    );
    assert.equal(profile.status, 200);
    assert.equal(profile.body.therapist.publicEmail, "contact@example.test");
});

test("public enquiry is associated with its slug therapist, not a supplied account ID", async () => {
    const intendedTherapist = await createTherapist("Intended Therapist", {
        isPublished: true
    });
    const otherTherapist = await createTherapist("Other Therapist", {
        isPublished: true
    });

    const response = await request(
        `/api/enquiries/${encodeURIComponent(intendedTherapist.slug)}`,
        {
            method: "POST",
            body: {
                ...validEnquiry,
                therapist: otherTherapist._id.toString()
            }
        }
    );
    assert.equal(response.status, 201);
    assert.match(response.body.message, /submitted successfully/);
    assert.equal(response.body.enquiryId, undefined);

    const stored = await Enquiry.findOne({
        clientEmail: validEnquiry.clientEmail
    }).select("+duplicateKey +duplicateWindow");
    assert.equal(stored.therapist.toString(), intendedTherapist._id.toString());
    assert.equal(stored.subject, validEnquiry.subject);
    assert.equal(stored.clientPhone, validEnquiry.clientPhone);
    assert.notEqual(stored.duplicateKey, validEnquiry.message);
    assert.equal(stored.duplicateKey.length, 64);
});

test("public enquiry rejects invalid fields and unpublished or inactive therapists", async () => {
    const published = await createTherapist("Published Therapist", {
        isPublished: true
    });
    const unpublished = await createTherapist("Unpublished Therapist");
    const inactive = await createTherapist("Inactive Therapist", {
        isPublished: true,
        isActive: false
    });

    const invalid = await request(`/api/enquiries/${published.slug}`, {
        method: "POST",
        body: {
            ...validEnquiry,
            clientEmail: "not-an-email",
            clientPhone: "call me"
        }
    });
    assert.equal(invalid.status, 400);

    const hiddenResponse = await request(`/api/enquiries/${unpublished.slug}`, {
        method: "POST",
        body: validEnquiry
    });
    assert.equal(hiddenResponse.status, 404);

    const inactiveResponse = await request(`/api/enquiries/${inactive.slug}`, {
        method: "POST",
        body: validEnquiry
    });
    assert.equal(inactiveResponse.status, 404);
    assert.equal(await Enquiry.countDocuments({}), 0);
});

test("concurrent duplicate enquiry submissions are prevented inside the ten-minute window", async () => {
    const therapist = await createTherapist("Duplicate Guard Therapist", {
        isPublished: true
    });
    const path = `/api/enquiries/${encodeURIComponent(therapist.slug)}`;

    const responses = await Promise.all([
        request(path, { method: "POST", body: validEnquiry }),
        request(path, { method: "POST", body: validEnquiry })
    ]);

    assert.deepEqual(
        responses.map((response) => response.status).sort(),
        [201, 409]
    );
    assert.equal(await Enquiry.countDocuments({}), 1);
});

test("public enquiry submissions require an allowed browser origin", async () => {
    const therapist = await createTherapist("Origin Check Therapist", {
        isPublished: true
    });
    const response = await request(`/api/enquiries/${therapist.slug}`, {
        method: "POST",
        body: validEnquiry,
        origin: "https://untrusted.example"
    });

    assert.equal(response.status, 403);
    assert.equal(await Enquiry.countDocuments({}), 0);
});

test("enquiry list and status updates remain isolated to the authenticated therapist", async () => {
    const therapistA = await createTherapist("Therapist A");
    const therapistB = await createTherapist("Therapist B");
    const tokenA = await accessToken(therapistA);
    const tokenB = await accessToken(therapistB);
    const enquiryA = await Enquiry.create({
        therapist: therapistA._id,
        clientName: "Visitor A",
        clientEmail: "visitor-a@example.test",
        subject: "Question A",
        message: "Private enquiry A"
    });
    const enquiryB = await Enquiry.create({
        therapist: therapistB._id,
        clientName: "Visitor B",
        clientEmail: "visitor-b@example.test",
        subject: "Question B",
        message: "Private enquiry B"
    });

    const unauthorized = await request("/api/enquiries/my-enquiries");
    assert.equal(unauthorized.status, 401);

    const listA = await request("/api/enquiries/my-enquiries", {
        token: tokenA
    });
    assert.equal(listA.status, 200);
    assert.deepEqual(
        listA.body.enquiries.map((item) => item._id),
        [enquiryA._id.toString()]
    );

    const crossTenantUpdate = await request(
        `/api/enquiries/${enquiryB._id}/status`,
        {
            method: "PATCH",
            token: tokenA,
            body: { status: "contacted" }
        }
    );
    assert.equal(crossTenantUpdate.status, 404);
    assert.equal(
        (await Enquiry.findById(enquiryB._id)).status,
        "new"
    );

    const update = await request(
        `/api/enquiries/${enquiryA._id}/status`,
        {
            method: "PATCH",
            token: tokenA,
            body: { status: "contacted" }
        }
    );
    assert.equal(update.status, 200);
    assert.equal(update.body.enquiry.status, "contacted");

    const listB = await request("/api/enquiries/my-enquiries", {
        token: tokenB
    });
    assert.deepEqual(
        listB.body.enquiries.map((item) => item._id),
        [enquiryB._id.toString()]
    );
});

test("public visitors cannot create client invitations", async () => {
    const response = await request("/api/client-invitations", {
        method: "POST",
        body: { clientId: new mongoose.Types.ObjectId().toString() }
    });
    assert.equal(response.status, 401);
    assert.equal(await ClientInvitation.countDocuments({}), 0);
});
