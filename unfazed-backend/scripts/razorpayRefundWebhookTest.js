const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { after, before, beforeEach, test } = require("node:test");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const originalKeyId = process.env.RAZORPAY_KEY_ID;
const originalKeySecret = process.env.RAZORPAY_KEY_SECRET;
process.env.RAZORPAY_KEY_ID = "rzp_test_synthetic";
process.env.RAZORPAY_KEY_SECRET = "synthetic-payment-secret";
const Client = require("../models/Client");
const ClientPackagePurchase = require("../models/ClientPackagePurchase");
const Invoice = require("../models/Invoice");
const Therapist = require("../models/Therapist");
const { handleRazorpayWebhook } = require("../controllers/razorpayWebhookController");

const originalWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
const webhookSecret = "synthetic-refund-webhook-secret";
process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;

let replicaSet;
let therapist;
let client;
let purchase;

before(async () => {
    replicaSet = await MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    const isolatedUri = replicaSet.getUri("unfazed_refund_webhook_test");
    assert.match(isolatedUri, /^mongodb:\/\/127\.0\.0\.1:/);
    await mongoose.connect(isolatedUri);
});

after(async () => {
    if (originalKeyId === undefined) {
        delete process.env.RAZORPAY_KEY_ID;
    } else {
        process.env.RAZORPAY_KEY_ID = originalKeyId;
    }
    if (originalKeySecret === undefined) {
        delete process.env.RAZORPAY_KEY_SECRET;
    } else {
        process.env.RAZORPAY_KEY_SECRET = originalKeySecret;
    }
    if (originalWebhookSecret === undefined) {
        delete process.env.RAZORPAY_WEBHOOK_SECRET;
    } else {
        process.env.RAZORPAY_WEBHOOK_SECRET = originalWebhookSecret;
    }
    await mongoose.disconnect();
    if (replicaSet) await replicaSet.stop();
});

beforeEach(async () => {
    await Promise.all([
        Client.deleteMany({}),
        ClientPackagePurchase.deleteMany({}),
        Invoice.deleteMany({}),
        Therapist.deleteMany({})
    ]);

    const suffix = new mongoose.Types.ObjectId().toString();
    therapist = await Therapist.create({
        name: "Synthetic Therapist",
        email: `${suffix}@example.test`,
        passwordHash: "synthetic-password-hash",
        slug: `therapist-${suffix}`
    });
    client = await Client.create({
        therapist: therapist._id,
        name: "Synthetic Client",
        email: `client-${suffix}@example.test`
    });
    purchase = await ClientPackagePurchase.create({
        client: client._id,
        clientAccount: new mongoose.Types.ObjectId(),
        therapist: therapist._id,
        package: new mongoose.Types.ObjectId(),
        packageSnapshot: {
            name: "Synthetic package",
            price: 100,
            sessions: 5,
            validityDays: 60
        },
        totalSessions: 5,
        remainingSessions: 5,
        status: "paid",
        paymentProvider: "razorpay",
        currency: "INR",
        paymentOrderId: `order_${suffix}`,
        paymentId: `pay_${suffix}`,
        paymentVerifiedAt: new Date()
    });
    const invoiceService = require("../services/invoiceService");
    await invoiceService.createInvoiceForPurchase(purchase);
});

function makeEvent({
    name = "refund.processed",
    refundId = "rfnd_synthetic",
    amount = 10000,
    status = name === "refund.failed" ? "failed" : "processed",
    paymentId = purchase.paymentId
} = {}) {
    return {
        entity: "event",
        event: name,
        created_at: 1767225600,
        payload: {
            refund: {
                entity: {
                    id: refundId,
                    entity: "refund",
                    amount,
                    currency: "INR",
                    payment_id: paymentId,
                    status,
                    created_at: 1767225500
                }
            },
            payment: {
                entity: {
                    id: paymentId,
                    entity: "payment",
                    amount: 10000,
                    currency: "INR",
                    status: "captured",
                    captured: true,
                    order_id: purchase.paymentOrderId,
                    amount_refunded: amount
                }
            }
        }
    };
}

function makeResponse() {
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

async function postEvent(event, eventId = "event_synthetic") {
    const rawBody = Buffer.from(JSON.stringify(event));
    const signature = crypto
        .createHmac("sha256", webhookSecret)
        .update(rawBody)
        .digest("hex");
    const res = makeResponse();
    await handleRazorpayWebhook({
        body: event,
        rawBody,
        headers: {
            "x-razorpay-signature": signature,
            "x-razorpay-event-id": eventId
        }
    }, res);
    return res;
}

test("full refund updates purchase and invoice atomically", async () => {
    const response = await postEvent(makeEvent());
    const [updatedPurchase, invoice] = await Promise.all([
        ClientPackagePurchase.findById(purchase._id),
        Invoice.findOne({ purchase: purchase._id })
    ]);

    assert.equal(response.statusCode, 200);
    assert.equal(updatedPurchase.status, "refunded");
    assert.equal(updatedPurchase.amountRefunded, 10000);
    assert.equal(updatedPurchase.refundStatus, "refunded");
    assert.equal(updatedPurchase.remainingSessions, 0);
    assert.equal(updatedPurchase.refunds[0].status, "processed");
    assert.equal(invoice.paymentStatus, "refunded");
    assert.equal(invoice.refundedAmount, 100);
    assert.equal(invoice.netPaidAmount, 0);
    assert.equal(await Invoice.countDocuments({ purchase: purchase._id }), 1);
});

test("partial refund leaves purchase paid and records net invoice amount", async () => {
    const response = await postEvent(makeEvent({ amount: 2500 }));
    const updatedPurchase = await ClientPackagePurchase.findById(purchase._id);
    const invoice = await Invoice.findOne({ purchase: purchase._id });

    assert.equal(response.statusCode, 200);
    assert.equal(updatedPurchase.status, "paid");
    assert.equal(updatedPurchase.amountRefunded, 2500);
    assert.equal(updatedPurchase.refundStatus, "partially_refunded");
    assert.equal(invoice.paymentStatus, "partially_refunded");
    assert.equal(invoice.refundedAmount, 25);
    assert.equal(invoice.netPaidAmount, 75);

    const analytics = await require("../services/therapistAnalyticsService")
        .getTherapistAnalytics(therapist._id, { range: "7d" }, false);
    assert.equal(analytics.overview.totalRevenue, 75);
});

test("created and speed-changed events preserve refund progression without double counting", async () => {
    const createdEvent = makeEvent({
        name: "refund.created",
        refundId: "rfnd_progression",
        amount: 2500,
        status: "created"
    });
    await postEvent(createdEvent, "event_created");
    let updatedPurchase = await ClientPackagePurchase.findById(purchase._id);
    assert.equal(updatedPurchase.refundStatus, "pending");
    assert.equal(updatedPurchase.amountRefunded, 0);

    const processedEvent = makeEvent({
        name: "refund.processed",
        refundId: "rfnd_progression",
        amount: 2500
    });
    await postEvent(processedEvent, "event_processed");
    const speedChangedEvent = makeEvent({
        name: "refund.speed_changed",
        refundId: "rfnd_progression",
        amount: 2500
    });
    speedChangedEvent.payload.refund.entity.speed_requested = "optimum";
    await postEvent(speedChangedEvent, "event_speed_changed");

    updatedPurchase = await ClientPackagePurchase.findById(purchase._id);
    assert.equal(updatedPurchase.amountRefunded, 2500);
    assert.equal(updatedPurchase.refunds.length, 1);
    assert.equal(updatedPurchase.refunds[0].status, "processed");
    assert.equal(updatedPurchase.refunds[0].speedRequested, "optimum");
});

test("separate partial refunds become full only when their processed sum reaches the payment amount", async () => {
    await postEvent(makeEvent({
        refundId: "rfnd_first_partial",
        amount: 4000
    }), "event_first_partial");
    let updatedPurchase = await ClientPackagePurchase.findById(purchase._id);
    assert.equal(updatedPurchase.status, "paid");
    assert.equal(updatedPurchase.amountRefunded, 4000);

    await postEvent(makeEvent({
        refundId: "rfnd_second_partial",
        amount: 6000
    }), "event_second_partial");
    updatedPurchase = await ClientPackagePurchase.findById(purchase._id);
    const invoice = await Invoice.findOne({ purchase: purchase._id });
    assert.equal(updatedPurchase.status, "refunded");
    assert.equal(updatedPurchase.amountRefunded, 10000);
    assert.equal(updatedPurchase.refunds.length, 2);
    assert.equal(invoice.paymentStatus, "refunded");
    assert.equal(invoice.refundedAmount, 100);
});

test("duplicate refund ID is not counted twice across different webhook IDs", async () => {
    const event = makeEvent({ amount: 2500 });
    await postEvent(event, "event_first");
    await postEvent(event, "event_retry");

    const updatedPurchase = await ClientPackagePurchase.findById(purchase._id);
    assert.equal(updatedPurchase.amountRefunded, 2500);
    assert.equal(updatedPurchase.refunds.length, 1);
    assert.equal(updatedPurchase.refundWebhookEventIds.length, 2);
});

test("duplicate webhook event ID is ignored even if its payload changes", async () => {
    await postEvent(makeEvent({ amount: 2500 }), "event_duplicate");
    const response = await postEvent(
        makeEvent({ refundId: "rfnd_other", amount: 5000 }),
        "event_duplicate"
    );

    const updatedPurchase = await ClientPackagePurchase.findById(purchase._id);
    assert.equal(response.statusCode, 200);
    assert.equal(updatedPurchase.refunds.length, 1);
    assert.equal(updatedPurchase.amountRefunded, 2500);
});

test("failed refund does not mark the purchase or invoice refunded", async () => {
    const response = await postEvent(makeEvent({
        name: "refund.failed",
        status: "failed",
        amount: 2500
    }));
    const updatedPurchase = await ClientPackagePurchase.findById(purchase._id);
    const invoice = await Invoice.findOne({ purchase: purchase._id });

    assert.equal(response.statusCode, 200);
    assert.equal(updatedPurchase.status, "paid");
    assert.equal(updatedPurchase.amountRefunded, 0);
    assert.equal(updatedPurchase.refundStatus, "failed");
    assert.equal(invoice.paymentStatus, "paid");
    assert.equal(invoice.refundStatus, "failed");
    assert.equal(invoice.refundedAmount, 0);
});

test("invalid signature does not mutate refund state", async () => {
    const event = makeEvent();
    const rawBody = Buffer.from(JSON.stringify(event));
    const response = makeResponse();
    await handleRazorpayWebhook({
        body: event,
        rawBody,
        headers: {
            "x-razorpay-signature": "0".repeat(64),
            "x-razorpay-event-id": "event_invalid"
        }
    }, response);

    const unchanged = await ClientPackagePurchase.findById(purchase._id);
    assert.equal(response.statusCode, 400);
    assert.equal(unchanged.amountRefunded, 0);
    assert.equal(unchanged.refunds.length, 0);
});

test("missing payment reference and missing purchase are handled safely", async () => {
    const missingPayment = makeEvent();
    delete missingPayment.payload.refund.entity.payment_id;
    const invalid = await postEvent(missingPayment);

    const missingPurchase = await postEvent(
        makeEvent({ paymentId: "pay_missing_synthetic" }),
        "event_missing_purchase"
    );
    assert.equal(invalid.statusCode, 400);
    assert.equal(missingPurchase.statusCode, 404);
});

test("concurrent duplicate refund events create one refund and one invoice", async () => {
    const event = makeEvent({ amount: 5000 });
    const responses = await Promise.all([
        postEvent(event, "event_concurrent"),
        postEvent(event, "event_concurrent")
    ]);
    const updatedPurchase = await ClientPackagePurchase.findById(purchase._id);

    assert.deepEqual(responses.map((response) => response.statusCode), [200, 200]);
    assert.equal(updatedPurchase.amountRefunded, 5000);
    assert.equal(updatedPurchase.refunds.length, 1);
    assert.equal(await Invoice.countDocuments({ purchase: purchase._id }), 1);
});

test("refund events without a captured payment are acknowledged but not applied", async () => {
    const event = makeEvent({ amount: 2500 });
    event.payload.payment.entity.captured = false;
    event.payload.payment.entity.status = "authorized";
    const response = await postEvent(event);
    const updatedPurchase = await ClientPackagePurchase.findById(purchase._id);

    assert.equal(response.statusCode, 200);
    assert.equal(updatedPurchase.amountRefunded, 0);
    assert.equal(updatedPurchase.refunds.length, 0);
});
