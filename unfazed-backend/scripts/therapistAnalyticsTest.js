require("dotenv").config({ quiet: true });

const crypto = require("crypto");
const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Client = require("../models/Client");
const ClientPackagePurchase = require("../models/ClientPackagePurchase");
const Invoice = require("../models/Invoice");
const Package = require("../models/Package");
const Subscription = require("../models/Subscription");
const Therapist = require("../models/Therapist");

const base = process.env.UNFAZED_API_URL || "http://127.0.0.1:5000/api";
const password = `Dummy-${crypto.randomBytes(8).toString("hex")}!`;
const stamp = crypto.randomBytes(6).toString("hex");
const results = [];
const therapistIds = [];

function record(name, passed, detail = "") {
    results.push({ name, passed });
    console.log(`${passed ? "PASS" : "FAIL"} - ${name}${detail ? `: ${detail}` : ""}`);
}

async function request(method, path, body, token) {
    const headers = {
        Origin: process.env.FRONTEND_URL || "http://localhost:5173"
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";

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
        name: `Analytics Test ${label}`,
        email: `${label}-${stamp}@example.test`,
        password
    });
    if (response.data?.therapist?.id) {
        therapistIds.push(response.data.therapist.id);
    }
    return { ...response, token: response.data?.token };
}

async function createClient(token, label) {
    return request("POST", "/clients", {
        name: `Dummy Analytics Client ${label}`,
        email: `analytics-${label}-${stamp}@example.test`
    }, token);
}

async function createPackage(therapistId, name) {
    return Package.create({
        therapist: therapistId,
        name,
        description: "Synthetic analytics test package",
        price: 120,
        sessions: 2,
        validityDays: 45,
        isActive: true
    });
}

async function createPurchase({
    therapistId,
    clientId,
    packageId,
    name,
    price,
    status,
    createdAt,
    paymentId = "",
    paymentVerifiedAt = null
}) {
    return ClientPackagePurchase.create({
        therapist: therapistId,
        client: clientId,
        clientAccount: new mongoose.Types.ObjectId(),
        package: packageId,
        packageSnapshot: {
            name,
            description: "Synthetic snapshot",
            price,
            sessions: 2,
            validityDays: 45
        },
        totalSessions: 2,
        remainingSessions: 2,
        status,
        paymentId,
        paymentVerifiedAt,
        createdAt
    });
}

async function cleanup() {
    if (!process.env.MONGO_URI || !therapistIds.length) return;
    if (mongoose.connection.readyState === 0) {
        await mongoose.connect(process.env.MONGO_URI);
    }
    const ids = therapistIds.map((id) => new mongoose.Types.ObjectId(id));
    await Appointment.deleteMany({ therapist: { $in: ids } });
    await Invoice.deleteMany({ therapist: { $in: ids } });
    await ClientPackagePurchase.deleteMany({ therapist: { $in: ids } });
    await Package.deleteMany({ therapist: { $in: ids } });
    await Client.deleteMany({ therapist: { $in: ids } });
    await Subscription.deleteMany({ therapist: { $in: ids } });
    await Therapist.deleteMany({ _id: { $in: ids } });
    await mongoose.disconnect();
}

async function createAppointment(therapistId, clientId, date, status, suffix) {
    const appointmentDate = new Date(date);
    const endDate = new Date(appointmentDate.getTime() + 60 * 60 * 1000);
    return Appointment.create({
        therapist: therapistId,
        client: clientId,
        title: `Dummy analytics appointment ${suffix}`,
        appointmentDate,
        endDate,
        status
    });
}

async function main() {
    try {
        const [therapistA, therapistB, emptyTherapist] = await Promise.all([
            registerTherapist("analytics-a"),
            registerTherapist("analytics-b"),
            registerTherapist("analytics-empty")
        ]);
        if (
            therapistA.status !== 201 ||
            therapistB.status !== 201 ||
            emptyTherapist.status !== 201
        ) {
            record("Disposable therapist registration", false);
            throw new Error("Unable to register analytics test therapists");
        }
        record("Disposable therapist registration", true);
        await mongoose.connect(process.env.MONGO_URI);

        const [clientA1Response, clientA2Response, clientBResponse] =
            await Promise.all([
                createClient(therapistA.token, "a1"),
                createClient(therapistA.token, "a2"),
                createClient(therapistB.token, "b1")
            ]);
        if (
            clientA1Response.status !== 201 ||
            clientA2Response.status !== 201 ||
            clientBResponse.status !== 201
        ) {
            throw new Error("Unable to create disposable analytics clients");
        }
        const clientA1 = clientA1Response.data.client;
        const clientA2 = clientA2Response.data.client;
        const clientB = clientBResponse.data.client;
        const therapistAId = therapistA.data.therapist.id;
        const therapistBId = therapistB.data.therapist.id;
        const now = new Date();
        const oldDate = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000);
        await Client.create({
            therapist: therapistAId,
            name: "Dummy Older Analytics Client",
            email: `analytics-old-${stamp}@example.test`,
            status: "inactive",
            createdAt: oldDate
        });
        const packageA = await createPackage(therapistAId, "Dummy Therapy Package A");
        const packageB = await createPackage(therapistBId, "Private Other-Therapist Package");

        const paidCurrent = await createPurchase({
            therapistId: therapistAId,
            clientId: clientA1._id,
            packageId: packageA._id,
            name: packageA.name,
            price: 120,
            status: "paid",
            createdAt: now,
            paymentId: `pay_test_${stamp}_current`,
            paymentVerifiedAt: now
        });
        const paidLastMonth = await createPurchase({
            therapistId: therapistAId,
            clientId: clientA2._id,
            packageId: packageA._id,
            name: packageA.name,
            price: 45,
            status: "paid",
            createdAt: oldDate,
            paymentId: `pay_test_${stamp}_previous`,
            paymentVerifiedAt: oldDate
        });
        await createPurchase({
            therapistId: therapistAId,
            clientId: clientA1._id,
            packageId: packageA._id,
            name: packageA.name,
            price: 900,
            status: "paid",
            createdAt: now
        });
        await createPurchase({
            therapistId: therapistAId,
            clientId: clientA1._id,
            packageId: packageA._id,
            name: packageA.name,
            price: 300,
            status: "pending",
            createdAt: now,
            paymentId: `pay_test_${stamp}_pending`
        });
        await createPurchase({
            therapistId: therapistAId,
            clientId: clientA1._id,
            packageId: packageA._id,
            name: packageA.name,
            price: 400,
            status: "failed",
            createdAt: now
        });
        await createPurchase({
            therapistId: therapistBId,
            clientId: clientB._id,
            packageId: packageB._id,
            name: packageB.name,
            price: 999,
            status: "paid",
            createdAt: now,
            paymentId: `pay_test_${stamp}_other`,
            paymentVerifiedAt: now
        });

        await Invoice.create({
            invoiceNumber: `TEST-ANALYTICS-${stamp}`,
            purchase: paidCurrent._id,
            therapist: therapistAId,
            client: clientA1._id,
            therapistSnapshot: {
                name: "Synthetic Therapist",
                email: `therapist-${stamp}@example.test`
            },
            clientSnapshot: {
                name: "Synthetic Client",
                email: `client-${stamp}@example.test`,
                phone: ""
            },
            packageSnapshot: {
                name: packageA.name,
                sessions: 2,
                price: 120
            },
            currency: "INR",
            subtotal: 120,
            taxAmount: 0,
            totalAmount: 120,
            paymentId: paidCurrent.paymentId,
            paymentOrderId: `order_test_${stamp}_current`,
            paymentStatus: "paid",
            paymentDate: now
        });

        const appointmentDates = [
            { days: -2, status: "completed", suffix: "completed" },
            { days: -1, status: "no-show", suffix: "no-show" },
            { days: -3, status: "cancelled", suffix: "cancelled" },
            { days: 2, status: "scheduled", suffix: "upcoming" }
        ];
        await Promise.all(appointmentDates.map(({ days, status, suffix }) =>
            createAppointment(
                therapistAId,
                clientA1._id,
                new Date(now.getTime() + days * 24 * 60 * 60 * 1000),
                status,
                suffix
            )
        ));
        await createAppointment(
            therapistAId,
            clientA2._id,
            oldDate,
            "completed",
            "outside-range"
        );
        await createAppointment(
            therapistBId,
            clientB._id,
            now,
            "no-show",
            "other-therapist"
        );

        const unauthenticated = await request(
            "GET",
            "/analytics/dashboard?range=30d"
        );
        record(
            "Unauthorized analytics access is denied",
            unauthenticated.status === 401
        );

        const freeDashboard = await request(
            "GET",
            "/analytics/dashboard?range=30d",
            undefined,
            therapistA.token
        );
        const freeData = freeDashboard.data;
        record(
            "Free tier receives basic analytics and an advanced upgrade notice",
            freeDashboard.status === 200 &&
                freeData.advancedAvailable === false &&
                freeData.upgradeRequired?.code === "UPGRADE_REQUIRED"
        );
        record(
            "Captured revenue excludes unverified paid records and invoices",
            freeData.overview?.totalRevenue === 120 &&
                freeData.overview?.successfulPayments === 1,
            JSON.stringify({
                totalRevenue: freeData.overview?.totalRevenue,
                successfulPayments: freeData.overview?.successfulPayments
            })
        );
        record(
            "Client and package analytics are scoped to the logged-in therapist",
            freeData.overview?.totalActiveClients === 2 &&
                freeData.overview?.newClients === 2 &&
                freeData.packageSales?.revenue === 120 &&
                !freeData.packageSales?.byPackage?.some(
                    (item) => item.packageName === packageB.name
                ),
            JSON.stringify({
                totalActiveClients: freeData.overview?.totalActiveClients,
                newClients: freeData.overview?.newClients,
                packageRevenue: freeData.packageSales?.revenue,
                leakedOtherPackage: freeData.packageSales?.byPackage?.some(
                    (item) => item.packageName === packageB.name
                )
            })
        );
        record(
            "Appointment totals and no-show rate are aggregated correctly",
            freeData.overview?.totalAppointments === 3 &&
                freeData.overview?.completedAppointments === 1 &&
                freeData.overview?.cancelledAppointments === 1 &&
                freeData.overview?.upcomingAppointments === 1 &&
                freeData.overview?.noShowAppointments === 1 &&
                freeData.overview?.noShowRate === 50,
            JSON.stringify({
                total: freeData.overview?.totalAppointments,
                completed: freeData.overview?.completedAppointments,
                cancelled: freeData.overview?.cancelledAppointments,
                upcoming: freeData.overview?.upcomingAppointments,
                noShow: freeData.overview?.noShowAppointments,
                noShowRate: freeData.overview?.noShowRate
            })
        );

        const datePresets = [
            { range: "7d", expectedRevenue: 120, expectedNewClients: 2 },
            { range: "30d", expectedRevenue: 120, expectedNewClients: 2 },
            { range: "3m", expectedRevenue: 165, expectedNewClients: 3 },
            { range: "6m", expectedRevenue: 165, expectedNewClients: 3 },
            { range: "12m", expectedRevenue: 165, expectedNewClients: 3 }
        ];
        const presetResults = {};
        let allPresetsSupported = true;
        for (const {
            range,
            expectedRevenue,
            expectedNewClients
        } of datePresets) {
            const response = await request(
                "GET",
                `/analytics/dashboard?range=${range}`,
                undefined,
                therapistA.token
            );
            if (
                response.status !== 200 ||
                response.data?.overview?.totalRevenue !== expectedRevenue ||
                response.data?.overview?.newClients !== expectedNewClients
            ) {
                allPresetsSupported = false;
            }
            presetResults[range] = {
                status: response.status,
                revenue: response.data?.overview?.totalRevenue,
                expectedRevenue,
                newClients: response.data?.overview?.newClients,
                expectedNewClients
            };
        }
        record(
            "Preset date filters include and exclude verified revenue correctly",
            allPresetsSupported,
            JSON.stringify(presetResults)
        );

        const customRange = await request(
            "GET",
            `/analytics/dashboard?range=custom&startDate=${now.toISOString().slice(0, 10)}&endDate=${now.toISOString().slice(0, 10)}`,
            undefined,
            therapistA.token
        );
        record(
            "Custom range includes the selected end date",
            customRange.status === 200 &&
                customRange.data?.overview?.totalRevenue === 120
        );

        const reversedRange = await request(
            "GET",
            "/analytics/dashboard?range=custom&startDate=2026-12-10&endDate=2026-12-01",
            undefined,
            therapistA.token
        );
        const invalidDate = await request(
            "GET",
            "/analytics/dashboard?range=custom&startDate=2026-02-31&endDate=2026-03-01",
            undefined,
            therapistA.token
        );
        const invalidPreset = await request(
            "GET",
            "/analytics/dashboard?range=all",
            undefined,
            therapistA.token
        );
        record(
            "Invalid and reversed date filters return 400",
            reversedRange.status === 400 &&
                invalidDate.status === 400 &&
                invalidPreset.status === 400
        );

        const emptyDashboard = await request(
            "GET",
            "/analytics/dashboard?range=30d",
            undefined,
            emptyTherapist.token
        );
        record(
            "Empty therapist data returns zero-valued analytics",
            emptyDashboard.status === 200 &&
                emptyDashboard.data?.overview?.totalRevenue === 0 &&
                emptyDashboard.data?.overview?.totalActiveClients === 0 &&
                emptyDashboard.data?.overview?.totalAppointments === 0
        );

        const otherTherapistDashboard = await request(
            "GET",
            "/analytics/dashboard?range=30d",
            undefined,
            therapistB.token
        );
        record(
            "A different therapist cannot see the first therapist's analytics",
            otherTherapistDashboard.status === 200 &&
                otherTherapistDashboard.data?.overview?.totalRevenue === 999 &&
                otherTherapistDashboard.data?.overview?.totalActiveClients === 1
        );

        await Subscription.findOneAndUpdate(
            { therapist: new mongoose.Types.ObjectId(therapistAId) },
            {
                $set: {
                    tier: "professional",
                    status: "active",
                    startDate: now,
                    endDate: null,
                    trialEndDate: null,
                    billingCycle: "none",
                    renewalDate: null
                }
            },
            {
                upsert: true,
                runValidators: true,
                setDefaultsOnInsert: true
            }
        );
        const advanced = await request(
            "GET",
            "/analytics/dashboard?range=12m",
            undefined,
            therapistA.token
        );
        const monthKeys = (advanced.data?.monthlyRevenue || [])
            .map((item) => item.month);
        const monthlyCorrect =
            advanced.data?.monthlyRevenue?.length === 2 &&
            advanced.data.monthlyRevenue.reduce(
                (total, item) => total + item.revenue,
                0
            ) === 165 &&
            advanced.data.clientGrowth?.length === 2 &&
            advanced.data.clientGrowth.reduce(
                (total, item) => total + item.newClients,
                0
            ) === 3;
        record(
            "Professional monthly revenue grouping uses verified capture dates",
            advanced.data?.advancedAvailable === true &&
                monthKeys.length === 2 &&
                monthlyCorrect
        );

        const lastThirty = await request(
            "GET",
            "/analytics/dashboard?range=30d",
            undefined,
            therapistA.token
        );
        record(
            "Selected date range excludes older captured revenue",
            lastThirty.status === 200 &&
                lastThirty.data?.overview?.totalRevenue === 120 &&
                lastThirty.data?.packageSales?.byPackage?.[0]?.sales === 1,
            JSON.stringify({
                status: lastThirty.status,
                revenue: lastThirty.data?.overview?.totalRevenue,
                packageSales: lastThirty.data?.packageSales?.byPackage
            })
        );

        const legacyEndpoint = await request(
            "GET",
            "/client-package-purchases/therapist-analytics?range=30d",
            undefined,
            therapistA.token
        );
        const paymentHistory = await request(
            "GET",
            "/client-package-purchases/therapist-history",
            undefined,
            therapistA.token
        );
        const appointmentsRoute = await request(
            "GET",
            "/appointments",
            undefined,
            therapistA.token
        );
        const invoicesRoute = await request(
            "GET",
            "/invoices",
            undefined,
            therapistA.token
        );
        const subscriptionRoute = await request(
            "GET",
            "/subscription",
            undefined,
            therapistA.token
        );
        record(
            "Existing analytics alias, appointment, payment, invoice, and subscription routes respond",
            legacyEndpoint.status === 200 &&
                paymentHistory.status === 200 &&
                appointmentsRoute.status === 200 &&
                invoicesRoute.status === 200 &&
                subscriptionRoute.status === 200
        );
    } catch (error) {
        record(
            "Analytics integration execution",
            false,
            error.cause?.code
                ? `${error.message} (${error.cause.code})`
                : error.message
        );
    } finally {
        try {
            await cleanup();
        } catch (error) {
            record("Disposable analytics data cleanup", false, error.message);
            if (mongoose.connection.readyState) await mongoose.disconnect();
        }
    }

    const failed = results.filter((result) => !result.passed);
    console.log(`\nAnalytics integration summary: ${results.length - failed.length}/${results.length} passed`);
    if (failed.length) process.exitCode = 1;
}

main();
