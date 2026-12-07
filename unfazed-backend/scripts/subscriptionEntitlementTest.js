require("dotenv").config({ quiet: true });

const crypto = require("crypto");
const mongoose = require("mongoose");
const Client = require("../models/Client");
const SessionNote = require("../models/SessionNote");
const Subscription = require("../models/Subscription");
const Therapist = require("../models/Therapist");

const base = process.env.UNFAZED_API_URL || "http://127.0.0.1:5000/api";
const password = `Dummy-${crypto.randomBytes(8).toString("hex")}!`;
const stamp = crypto.randomBytes(6).toString("hex");
const results = [];
const therapistIds = [];
const clientIds = [];
const noteIds = [];

function record(name, status, detail = "") {
    results.push({ name, status });
    console.log(`${status} - ${name}${detail ? `: ${detail}` : ""}`);
}

async function request(method, path, body, token, testKey) {
    const headers = {
        Origin: process.env.FRONTEND_URL || "http://localhost:5173"
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (testKey) headers["x-unfazed-subscription-test-key"] = testKey;

    const response = await fetch(`${base}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
    });

    let data = null;
    try {
        data = await response.json();
    } catch {
        data = null;
    }
    return { status: response.status, data };
}

async function registerTherapist(label) {
    const response = await request("POST", "/auth/register", {
        name: `Subscription Test ${label}`,
        email: `${label}-${stamp}@example.test`,
        password
    });

    if (response.status === 201 && response.data?.therapist?.id) {
        therapistIds.push(response.data.therapist.id);
    }
    return { ...response, token: response.data?.token };
}

async function addClient(token, index) {
    const response = await request("POST", "/clients", {
        name: `Dummy Subscription Client ${index}`,
        email: `client-${index}-${stamp}@example.test`
    }, token);
    if (response.data?.client?._id) clientIds.push(response.data.client._id);
    return response;
}

async function setTestTier(token, tier, key) {
    return request("POST", "/subscription/test-tier", { tier }, token, key);
}

async function createNote(token, clientId, templateType, title) {
    const response = await request("POST", "/session-notes", {
        clientId,
        title,
        noteType: "private",
        templateType,
        content: "Synthetic subscription entitlement test note"
    }, token);
    if (response.data?.note?._id) noteIds.push(response.data.note._id);
    return response;
}

async function cleanup() {
    if (!process.env.MONGO_URI || !therapistIds.length) return;
    if (mongoose.connection.readyState === 0) {
        await mongoose.connect(process.env.MONGO_URI);
    }
    const ids = therapistIds.map((id) => new mongoose.Types.ObjectId(id));
    const ownedClientIds = clientIds.map((id) => new mongoose.Types.ObjectId(id));
    const ownedNoteIds = noteIds.map((id) => new mongoose.Types.ObjectId(id));

    if (ownedNoteIds.length) {
        await SessionNote.deleteMany({ _id: { $in: ownedNoteIds } });
    }
    if (ownedClientIds.length) {
        await Client.deleteMany({ _id: { $in: ownedClientIds } });
    }
    if (ids.length) {
        await Subscription.deleteMany({ therapist: { $in: ids } });
        await Therapist.deleteMany({ _id: { $in: ids } });
    }
    await mongoose.disconnect();
}

async function run() {
    try {
        const therapistA = await registerTherapist("tier-a");
        const therapistB = await registerTherapist("tier-b");
        if (therapistA.status !== 201 || therapistB.status !== 201) {
            record("Disposable therapist registration", "FAIL");
            throw new Error("Unable to register disposable therapists");
        }
        record("Disposable therapist registration", "PASS");

        const freePlan = await request("GET", "/subscription", undefined, therapistA.token);
        record(
            "New therapist defaults to Free",
            freePlan.status === 200 && freePlan.data?.effectiveTier?.id === "free"
                ? "PASS"
                : "FAIL"
        );

        const tierConfig = await request(
            "GET",
            "/subscription/tiers",
            undefined,
            therapistA.token
        );
        const freeTier = tierConfig.data?.tiers?.find((tier) => tier.id === "free");
        const professionalTier = tierConfig.data?.tiers?.find(
            (tier) => tier.id === "professional"
        );
        const premiumTier = tierConfig.data?.tiers?.find((tier) => tier.id === "premium");
        record(
            "Central tier configuration publishes the expected limits",
            tierConfig.status === 200 &&
                freeTier?.limits.activeClients === 5 &&
                professionalTier?.limits.activeClients === 50 &&
                premiumTier?.limits.activeClients === null
                ? "PASS"
                : "FAIL"
        );

        const allowedGeneral = await request(
            "GET",
            "/subscription/features",
            undefined,
            therapistA.token
        );
        const generalFeature = allowedGeneral.data?.features?.find(
            (feature) => feature.key === "notes.template.general"
        );
        record(
            "Free tier exposes allowed core features",
            allowedGeneral.status === 200 &&
                generalFeature?.available === true
                ? "PASS"
                : "FAIL"
        );

        let firstClient;
        let createdAllFive = true;
        for (let index = 1; index <= 5; index += 1) {
            const result = await addClient(therapistA.token, index);
            if (index === 1) firstClient = result.data?.client;
            if (result.status !== 201) createdAllFive = false;
        }
        record("Free therapist can create five active clients", createdAllFive ? "PASS" : "FAIL");

        const usage = await request(
            "GET",
            "/subscription/usage",
            undefined,
            therapistA.token
        );
        const basicFinancialSummary = await request(
            "GET",
            "/subscription/financial-summary",
            undefined,
            therapistA.token
        );
        record(
            "Free tier usage and basic financial summary are available",
            usage.status === 200 &&
                usage.data?.usage?.activeClients === 5 &&
                basicFinancialSummary.status === 200
                ? "PASS"
                : "FAIL"
        );

        const freeAnalytics = await request(
            "GET",
            "/client-package-purchases/therapist-analytics",
            undefined,
            therapistA.token
        );
        record(
            "Free therapist can access basic analytics and sees advanced upgrade guidance",
            freeAnalytics.status === 200 &&
                freeAnalytics.data?.advancedAvailable === false &&
                freeAnalytics.data?.upgradeRequired?.code === "UPGRADE_REQUIRED"
                ? "PASS"
                : "FAIL"
        );

        const sixthClient = await addClient(therapistA.token, 6);
        record(
            "Free therapist cannot create a sixth active client",
            sixthClient.status === 403 &&
                sixthClient.data?.code === "ACTIVE_CLIENT_LIMIT_REACHED"
                ? "PASS"
                : "FAIL"
        );

        const deactivated = await request(
            "PUT",
            `/clients/${clientIds[4]}`,
            { status: "inactive" },
            therapistA.token
        );
        const concurrentClients = await Promise.all([
            addClient(therapistA.token, 6),
            addClient(therapistA.token, 7),
            addClient(therapistA.token, 8)
        ]);
        const reactivation = await request(
            "PUT",
            `/clients/${clientIds[4]}`,
            { status: "active" },
            therapistA.token
        );
        record(
            "Concurrent client creation respects the Free active-client cap",
            deactivated.status === 200 &&
                concurrentClients.filter((result) => result.status === 201).length === 1 &&
                concurrentClients.filter((result) => result.status === 403).length === 2 &&
                reactivation.status === 403
                ? "PASS"
                : "FAIL",
            JSON.stringify({
                deactivation: deactivated.status,
                concurrent: concurrentClients.map((result) => result.status),
                reactivation: reactivation.status
            })
        );

        const generalNote = await createNote(
            therapistA.token,
            firstClient?._id,
            "general",
            "Disposable General Note"
        );
        record(
            "Free therapist can create a General note",
            generalNote.status === 201 ? "PASS" : "FAIL"
        );

        const freeSoap = await createNote(
            therapistA.token,
            firstClient?._id,
            "SOAP",
            "Disposable Free SOAP Attempt"
        );
        const freeDap = await createNote(
            therapistA.token,
            firstClient?._id,
            "DAP",
            "Disposable Free DAP Attempt"
        );
        record(
            "Free therapist is blocked from SOAP/DAP",
            freeSoap.status === 403 &&
                freeSoap.data?.code === "UPGRADE_REQUIRED" &&
                freeDap.status === 403 &&
                freeDap.data?.code === "UPGRADE_REQUIRED"
                ? "PASS"
                : "FAIL"
        );

        const noKeyUpgrade = await setTestTier(therapistA.token, "professional");
        record(
            "Tier cannot be upgraded by request-body manipulation",
            noKeyUpgrade.status === 403 ? "PASS" : "FAIL"
        );

        const ownPlanB = await request("GET", "/subscription", undefined, therapistB.token);
        const foreignPath = await request(
            "GET",
            `/subscription/${therapistA.data.therapist.id}`,
            undefined,
            therapistB.token
        );
        record(
            "Therapists cannot read another therapist subscription",
            ownPlanB.status === 200 &&
                ownPlanB.data?.effectiveTier?.id === "free" &&
                foreignPath.status === 404
                ? "PASS"
                : "FAIL"
        );

        const testKey = process.env.SUBSCRIPTION_TEST_KEY;
        if (testKey) {
            const professional = await setTestTier(
                therapistA.token,
                "professional",
                testKey
            );
            const professionalPlan = await request(
                "GET",
                "/subscription",
                undefined,
                therapistA.token
            );
            record(
                "Authorized test workflow sets Professional tier",
                professional.status === 200 &&
                    professionalPlan.data?.effectiveTier?.id === "professional"
                    ? "PASS"
                    : "FAIL"
            );

            let createdThroughFifty = true;
            for (let index = 9; index <= 53; index += 1) {
                if ((await addClient(therapistA.token, index)).status !== 201) {
                    createdThroughFifty = false;
                    break;
                }
            }
            record(
                "Professional therapist can reach 50 active clients",
                createdThroughFifty ? "PASS" : "FAIL"
            );
            const fiftyFirst = await addClient(therapistA.token, 54);
            record(
                "Professional therapist cannot exceed 50 active clients",
                fiftyFirst.status === 403 ? "PASS" : "FAIL"
            );

            const soapNote = await createNote(
                therapistA.token,
                firstClient?._id,
                "SOAP",
                "Disposable Professional SOAP"
            );
            const dapNote = await createNote(
                therapistA.token,
                firstClient?._id,
                "DAP",
                "Disposable Professional DAP"
            );
            record(
                "Professional therapist can create SOAP and DAP notes",
                soapNote.status === 201 && dapNote.status === 201 ? "PASS" : "FAIL"
            );

            const advancedAnalytics = await request(
                "GET",
                "/client-package-purchases/therapist-analytics",
                undefined,
                therapistA.token
            );
            record(
                "Professional therapist can access advanced analytics",
                advancedAnalytics.status === 200 ? "PASS" : "FAIL"
            );

            const cancelled = await request(
                "POST",
                "/subscription/cancel",
                undefined,
                therapistA.token
            );
            const afterCancel = await request(
                "GET",
                "/subscription",
                undefined,
                therapistA.token
            );
            record(
                "Therapist can cancel their own subscription",
                cancelled.status === 200 &&
                    afterCancel.data?.effectiveTier?.id === "free"
                    ? "PASS"
                    : "FAIL"
            );

            const premium = await setTestTier(therapistA.token, "premium", testKey);
            const premiumUsage = await request(
                "GET",
                "/subscription/usage",
                undefined,
                therapistA.token
            );
            const extraClient = await addClient(therapistA.token, 55);
            record(
                "Premium tier has no configured active-client cap",
                premium.status === 200 &&
                    premiumUsage.data?.usage?.activeClientLimit === null &&
                    extraClient.status === 201
                    ? "PASS"
                    : "FAIL"
            );

            await mongoose.connect(process.env.MONGO_URI);
            await Subscription.updateOne(
                { therapist: therapistA.data.therapist.id },
                {
                    $set: {
                        status: "expired",
                        endDate: new Date(Date.now() - 86400000)
                    }
                }
            );
            const expiredPlan = await request(
                "GET",
                "/subscription",
                undefined,
                therapistA.token
            );
            const expiredSoap = await createNote(
                therapistA.token,
                firstClient?._id,
                "SOAP",
                "Disposable Expired SOAP Attempt"
            );
            const expiredSoapUpdate = await request(
                "PUT",
                `/session-notes/${soapNote.data?.note?._id}`,
                { content: "Update after plan expiration" },
                therapistA.token
            );
            record(
                "Expired subscription safely falls back to Free entitlements",
                expiredPlan.data?.effectiveTier?.id === "free" &&
                    expiredSoap.status === 403 &&
                    expiredSoapUpdate.status === 403
                    ? "PASS"
                    : "FAIL"
            );
        } else {
            record(
                "Professional, Premium, and expiration integration cases",
                "NOT TESTED",
                "Set the test-only SUBSCRIPTION_TEST_KEY in the test process and enable test-tier management on a non-production backend."
            );
        }

        const clientNotes = await request(
            "GET",
            "/client-portal/notes",
            undefined,
            undefined
        );
        record(
            "Client note API requires client authentication",
            clientNotes.status === 401 ? "PASS" : "FAIL"
        );
    } catch (error) {
        record(
            "Subscription integration run",
            "FAIL",
            error.cause?.code
                ? `${error.message} (${error.cause.code})`
                : error.message
        );
    } finally {
        try {
            await cleanup();
        } catch (error) {
            record("Disposable test-data cleanup", "FAIL", error.message);
        } finally {
            if (mongoose.connection.readyState) await mongoose.disconnect();
        }
    }

    const failed = results.some((result) => result.status === "FAIL");
    const notTested = results.some((result) => result.status === "NOT TESTED");
    console.log(
        `Subscription tests: ${results.filter((result) => result.status === "PASS").length} passed, ` +
        `${results.filter((result) => result.status === "FAIL").length} failed, ` +
        `${results.filter((result) => result.status === "NOT TESTED").length} not tested.`
    );
    if (failed || notTested) process.exitCode = 1;
}

run();
