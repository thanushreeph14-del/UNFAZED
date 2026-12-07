const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const Appointment = require("../models/Appointment");
const Client = require("../models/Client");
const ClientPackagePurchase = require("../models/ClientPackagePurchase");
const Package = require("../models/Package");
const {
    getTherapistAnalytics,
    resolveDateRange
} = require("../services/therapistAnalyticsService");

const DAY_MS = 24 * 60 * 60 * 1000;

let replicaSet;
let therapistId;
let otherTherapistId;
let clientId;
let packageId;

function daysFromNow(days) {
    return new Date(Date.now() + days * DAY_MS);
}

async function setCreatedAt(model, id, date) {
    await model.collection.updateOne(
        { _id: id },
        { $set: { createdAt: date } }
    );
}

async function createPurchase({
    client,
    therapist,
    packageId: packageReference,
    status,
    createdAt = new Date(),
    paymentVerifiedAt = null,
    price,
    amountRefunded = 0,
    refundStatus = "none",
    paymentId = ""
}) {
    const purchase = await ClientPackagePurchase.create({
        client,
        clientAccount: new mongoose.Types.ObjectId(),
        therapist,
        package: packageReference,
        packageSnapshot: {
            name: "Synthetic Analytics Package",
            description: "Test-only package",
            price,
            sessions: 2,
            validityDays: 30
        },
        totalSessions: 2,
        remainingSessions: 2,
        status,
        paymentId,
        paymentVerifiedAt,
        amountRefunded,
        refundStatus,
        createdAt
    });

    await setCreatedAt(ClientPackagePurchase, purchase._id, createdAt);
    return purchase;
}

before(async () => {
    replicaSet = await MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    const isolatedUri = replicaSet.getUri("unfazed_analytics_service_test");
    assert.match(isolatedUri, /^mongodb:\/\/127\.0\.0\.1:/);
    assert.match(isolatedUri, /unfazed_analytics_service_test/);
    await mongoose.connect(isolatedUri);
    await Promise.all([
        Appointment.init(),
        Client.init(),
        ClientPackagePurchase.init(),
        Package.init()
    ]);

    therapistId = new mongoose.Types.ObjectId();
    otherTherapistId = new mongoose.Types.ObjectId();
    packageId = new mongoose.Types.ObjectId();

    const [activeClient, recentInactiveClient, oldClient, otherClient] =
        await Promise.all([
            Client.create({
                therapist: therapistId,
                name: "Synthetic Active Client",
                email: "active@example.test",
                status: "active"
            }),
            Client.create({
                therapist: therapistId,
                name: "Synthetic Recent Inactive Client",
                email: "recent-inactive@example.test",
                status: "inactive"
            }),
            Client.create({
                therapist: therapistId,
                name: "Synthetic Older Client",
                email: "older@example.test",
                status: "inactive"
            }),
            Client.create({
                therapist: otherTherapistId,
                name: "Synthetic Other Therapist Client",
                email: "other@example.test",
                status: "active"
            })
        ]);
    clientId = activeClient._id;
    await setCreatedAt(Client, oldClient._id, daysFromNow(-40));

    await Package.create([
        {
            _id: packageId,
            therapist: therapistId,
            name: "Synthetic Analytics Package",
            description: "Test-only active package",
            price: 100,
            sessions: 2,
            validityDays: 30,
            isActive: true
        },
        {
            therapist: therapistId,
            name: "Synthetic Inactive Package",
            description: "Test-only inactive package",
            price: 50,
            sessions: 1,
            validityDays: 15,
            isActive: false
        }
    ]);

    await Promise.all([
        createPurchase({
            client: activeClient._id,
            therapist: therapistId,
            packageId,
            status: "paid",
            paymentId: "synthetic-current-payment",
            paymentVerifiedAt: daysFromNow(-2),
            price: 100,
            amountRefunded: 2500,
            refundStatus: "partially_refunded"
        }),
        createPurchase({
            client: activeClient._id,
            therapist: therapistId,
            packageId,
            status: "pending",
            price: 50
        }),
        createPurchase({
            client: oldClient._id,
            therapist: therapistId,
            packageId,
            status: "paid",
            paymentId: "synthetic-old-purchase-current-payment",
            createdAt: daysFromNow(-40),
            paymentVerifiedAt: daysFromNow(-1),
            price: 40
        }),
        createPurchase({
            client: recentInactiveClient._id,
            therapist: therapistId,
            packageId,
            status: "refunded",
            paymentId: "synthetic-refunded-payment",
            paymentVerifiedAt: daysFromNow(-1),
            price: 30,
            amountRefunded: 3000,
            refundStatus: "refunded"
        }),
        createPurchase({
            client: otherClient._id,
            therapist: otherTherapistId,
            packageId,
            status: "paid",
            paymentId: "synthetic-other-therapist-payment",
            paymentVerifiedAt: daysFromNow(-1),
            price: 1000
        })
    ]);

    await Appointment.create([
        {
            therapist: therapistId,
            client: clientId,
            appointmentDate: daysFromNow(-5),
            endDate: daysFromNow(-5 + 1 / 24),
            status: "completed"
        },
        {
            therapist: therapistId,
            client: clientId,
            appointmentDate: daysFromNow(-4),
            endDate: daysFromNow(-4 + 1 / 24),
            status: "cancelled"
        },
        {
            therapist: therapistId,
            client: clientId,
            appointmentDate: daysFromNow(-3),
            endDate: daysFromNow(-3 + 1 / 24),
            status: "no-show"
        },
        {
            therapist: therapistId,
            client: clientId,
            appointmentDate: daysFromNow(5),
            endDate: daysFromNow(5 + 1 / 24),
            status: "scheduled"
        },
        {
            therapist: therapistId,
            client: clientId,
            appointmentDate: daysFromNow(60),
            endDate: daysFromNow(60 + 1 / 24),
            status: "scheduled"
        },
        {
            therapist: otherTherapistId,
            client: otherClient._id,
            appointmentDate: daysFromNow(-2),
            endDate: daysFromNow(-2 + 1 / 24),
            status: "completed"
        }
    ]);
});

after(async () => {
    if (mongoose.connection.readyState) await mongoose.disconnect();
    if (replicaSet) await replicaSet.stop();
});

test("analytics preserves date, payment capture, and therapist isolation semantics", async () => {
    await setCreatedAt(Client, (await Client.findOne({
        therapist: therapistId,
        email: "recent-inactive@example.test"
    }))._id, daysFromNow(-1));

    const analytics = await getTherapistAnalytics(
        therapistId,
        { range: "30d" },
        true
    );

    assert.equal(analytics.overview.totalActiveClients, 1);
    assert.equal(analytics.overview.newClients, 2);
    assert.equal(analytics.overview.totalPurchases, 3);
    assert.equal(analytics.overview.pendingPayments, 1);
    assert.equal(analytics.overview.totalRevenue, 115);
    assert.equal(analytics.overview.successfulPayments, 2);
    assert.equal(analytics.packageSales.refundedPurchases, 1);
    assert.equal(analytics.packageSales.partiallyRefundedPurchases, 1);
    assert.equal(analytics.packageSales.byPackage.length, 1);
    assert.equal(analytics.packageSales.byPackage[0].revenue, 115);
    assert.equal(analytics.monthlyRevenue.length, 1);
    assert.equal(analytics.monthlyRevenue[0].revenue, 115);
    assert.equal(analytics.clientGrowth[0].newClients, 2);
    assert.equal(analytics.overview.totalAppointments, 3);
    assert.equal(analytics.overview.completedAppointments, 1);
    assert.equal(analytics.overview.cancelledAppointments, 1);
    assert.equal(analytics.overview.noShowAppointments, 1);
    assert.equal(analytics.overview.noShowRate, 50);
    assert.equal(analytics.overview.upcomingAppointments, 2);
    assert.equal(analytics.overview.totalPackages, 2);
    assert.equal(analytics.overview.activePackages, 1);
});

test("basic analytics omits advanced breakdowns but preserves summary totals", async () => {
    const analytics = await getTherapistAnalytics(
        therapistId,
        { range: "30d" },
        false
    );

    assert.equal(analytics.overview.totalRevenue, 115);
    assert.deepEqual(analytics.packageSales.byPackage, []);
    assert.deepEqual(analytics.monthlyRevenue, []);
    assert.deepEqual(analytics.clientGrowth, []);
    assert.equal(analytics.upgradeRequired.code, "UPGRADE_REQUIRED");
});

test("custom date ranges validate calendar dates and inclusive endpoints", () => {
    const valid = resolveDateRange({
        range: "custom",
        startDate: "2026-02-28",
        endDate: "2026-03-01"
    });
    assert.equal(valid.startDate.toISOString(), "2026-02-28T00:00:00.000Z");
    assert.equal(valid.endExclusive.toISOString(), "2026-03-02T00:00:00.000Z");
    assert.match(
        resolveDateRange({
            range: "custom",
            startDate: "2026-02-30",
            endDate: "2026-03-01"
        }).error,
        /valid YYYY-MM-DD/
    );
});
