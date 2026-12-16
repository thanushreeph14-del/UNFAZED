const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { after, before, beforeEach, test } = require("node:test");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

process.env.RAZORPAY_KEY_ID = "rzp_test_synthetic";
process.env.RAZORPAY_KEY_SECRET = "synthetic-payment-secret";
process.env.RAZORPAY_WEBHOOK_SECRET = "synthetic-webhook-secret";
process.env.RAZORPAY_PLAN_PROFESSIONAL_ID = "plan_professional_synthetic";
process.env.RAZORPAY_PLAN_PREMIUM_ID = "plan_premium_synthetic";

const razorpay = require("../config/razorpay");
const Client = require("../models/Client");
const ClientPackagePurchase = require("../models/ClientPackagePurchase");
const Invoice = require("../models/Invoice");
const Notification = require("../models/Notification");
const Package = require("../models/Package");
const Subscription = require("../models/Subscription");
const Therapist = require("../models/Therapist");
const {
    createPackagePurchase
} = require("../controllers/clientPackagePurchaseController");
const {
    createRazorpayOrder,
    verifyRazorpayPayment
} = require("../controllers/razorpayController");
const {
    handleRazorpayWebhook
} = require("../controllers/razorpayWebhookController");
const {
    cancelSubscription,
    createRazorpaySubscription,
    getMySubscription,
    reconcileRazorpaySubscription,
    verifyRazorpaySubscription
} = require("../controllers/subscriptionController");
const {
    resolveEffectiveTier
} = require("../services/entitlementService");
const {
    verifySubscriptionSignature
} = require("../services/razorpaySubscriptionService");
const { requireFeature } = require("../middleware/entitlementMiddleware");

const paymentSecret = process.env.RAZORPAY_KEY_SECRET;
const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
let db;
let therapist;
let client;
let clientAccountId;
let testPackage;
let nextOrder = 0;
const orders = new Map();
const payments = new Map();
let providerSubscription;
let providerInvoices;
let createdSubscriptionCount = 0;
let subscriptionCreateInput;
let cancellationArguments;

function response() {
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

function deferred() {
    let resolve;
    const promise = new Promise((done) => {
        resolve = done;
    });
    return { promise, resolve };
}

function makeRequest(body = {}) {
    return {
        body,
        clientId: client._id,
        clientAccountId,
        therapistId: therapist._id
    };
}

async function createPendingPurchase() {
    const res = response();
    await createPackagePurchase(
        makeRequest({ packageId: testPackage._id.toString() }),
        res
    );
    assert.equal(res.statusCode, 201);
    return res.body.purchase;
}

async function createOrderFor(purchaseId) {
    const res = response();
    await createRazorpayOrder(
        makeRequest({ purchaseId: purchaseId.toString() }),
        res
    );
    return res;
}

function orderPaymentSignature(orderId, paymentId) {
    return crypto
        .createHmac("sha256", paymentSecret)
        .update(`${orderId}|${paymentId}`)
        .digest("hex");
}

function subscriptionPaymentSignature(subscriptionId, paymentId) {
    return crypto
        .createHmac("sha256", paymentSecret)
        .update(`${paymentId}|${subscriptionId}`)
        .digest("hex");
}

function signedWebhook(event, eventId) {
    const rawBody = Buffer.from(JSON.stringify(event));
    const signature = crypto
        .createHmac("sha256", webhookSecret)
        .update(rawBody)
        .digest("hex");
    const res = response();
    return handleRazorpayWebhook({
        body: event,
        rawBody,
        headers: {
            "x-razorpay-signature": signature,
            "x-razorpay-event-id": eventId
        }
    }, res).then(() => res);
}

before(async () => {
    const replSet = await MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    db = replSet;
    await mongoose.connect(replSet.getUri("unfazed_razorpay_flow_test"));
});

after(async () => {
    await mongoose.disconnect();
    if (db) await db.stop();
});

beforeEach(async () => {
    await Promise.all([
        Client.deleteMany({}),
        ClientPackagePurchase.deleteMany({}),
        Invoice.deleteMany({}),
        Notification.deleteMany({}),
        Package.deleteMany({}),
        Subscription.deleteMany({}),
        Therapist.deleteMany({})
    ]);

    orders.clear();
    payments.clear();
    nextOrder = 0;
    providerSubscription = null;
    providerInvoices = [];
    createdSubscriptionCount = 0;
    subscriptionCreateInput = null;
    cancellationArguments = null;

    therapist = await Therapist.create({
        name: "Synthetic Payment Therapist",
        email: `therapist-${new mongoose.Types.ObjectId()}@example.test`,
        passwordHash: "synthetic-password-hash",
        slug: `therapist-${new mongoose.Types.ObjectId()}`
    });
    client = await Client.create({
        therapist: therapist._id,
        name: "Synthetic Payment Client",
        email: `client-${new mongoose.Types.ObjectId()}@example.test`
    });
    clientAccountId = new mongoose.Types.ObjectId();
    testPackage = await Package.create({
        therapist: therapist._id,
        name: "Synthetic package",
        description: "Test-only package",
        price: 125.5,
        sessions: 5,
        validityDays: 60,
        isActive: true
    });

    razorpay.orders.create = async (input) => {
        nextOrder += 1;
        const order = {
            id: `order_synthetic_${nextOrder}`,
            amount: input.amount,
            currency: input.currency,
            status: "created"
        };
        orders.set(order.id, order);
        return order;
    };
    razorpay.orders.fetch = async (id) => {
        const order = orders.get(id);
        if (!order) throw new Error("Synthetic order missing");
        return order;
    };
    razorpay.payments.fetch = async (id) => {
        const payment = payments.get(id);
        if (!payment) throw new Error("Synthetic payment missing");
        return payment;
    };
    razorpay.plans.fetch = async (id) => {
        const tier = id === process.env.RAZORPAY_PLAN_PROFESSIONAL_ID
            ? "professional"
            : "premium";
        const billing = require("../config/subscriptionTiers").TIERS[tier].billing;
        return {
            id,
            period: "monthly",
            interval: 1,
            item: {
                amount: billing.amountInPaise,
                currency: "INR"
            }
        };
    };
    razorpay.subscriptions.create = async (input) => {
        createdSubscriptionCount += 1;
        subscriptionCreateInput = input;
        providerSubscription = {
            id: "sub_synthetic_1",
            plan_id: input.plan_id,
            status: "created",
            notes: input.notes,
            current_start: null,
            current_end: null
        };
        return providerSubscription;
    };
    razorpay.subscriptions.fetch = async (id) => {
        if (!providerSubscription || providerSubscription.id !== id) {
            throw new Error("Synthetic subscription missing");
        }
        return providerSubscription;
    };
    razorpay.invoices.all = async ({ subscription_id, count, skip }) => {
        const matching = providerInvoices.filter((invoice) =>
            invoice.subscription_id === subscription_id
        );
        return {
            count: matching.length,
            items: matching.slice(skip, skip + count)
        };
    };
    razorpay.subscriptions.cancel = async (id, cancelAtCycleEnd) => {
        cancellationArguments = { id, cancelAtCycleEnd };
        providerSubscription = {
            ...providerSubscription,
            status: cancelAtCycleEnd ? "active" : "cancelled",
            cancel_at_cycle_end: cancelAtCycleEnd ? 1 : 0,
            current_end: cancelAtCycleEnd
                ? Math.floor(Date.now() / 1000) + 86400
                : null
        };
        return providerSubscription;
    };
});

async function createPaidPremiumSubscriptionFixture() {
    const created = response();
    await createRazorpaySubscription(
        { body: { tier: "premium" }, therapistId: therapist._id },
        created
    );
    const now = Math.floor(Date.now() / 1000);
    providerSubscription = {
        ...providerSubscription,
        status: "active",
        current_start: null,
        current_end: null,
        created_at: now,
        charge_at: now + 30 * 86400
    };
    const paymentId = "pay_premium_reconciled";
    payments.set(paymentId, {
        id: paymentId,
        amount: 99900,
        currency: "INR",
        status: "captured",
        captured: true,
        created_at: now
    });
    providerInvoices = [{
        id: "inv_premium_reconciled",
        subscription_id: providerSubscription.id,
        payment_id: paymentId,
        status: "paid",
        amount: 99900,
        amount_paid: 99900,
        currency: "INR",
        paid_at: now
    }];

    return { now, paymentId };
}

test("package purchase reuses a pending record and prices orders from MongoDB", async () => {
    const first = await createPendingPurchase();
    const duplicateResponse = response();
    await createPackagePurchase(
        makeRequest({ packageId: testPackage._id.toString() }),
        duplicateResponse
    );
    assert.equal(duplicateResponse.statusCode, 201);
    assert.equal(
        duplicateResponse.body.purchase._id.toString(),
        first._id.toString()
    );

    await Package.updateOne({ _id: testPackage._id }, { $set: { price: 175.25 } });
    const orderResponse = await createOrderFor(first._id);
    const purchase = await ClientPackagePurchase.findById(first._id);

    assert.equal(orderResponse.statusCode, 201);
    assert.equal(orderResponse.body.order.amount, 17525);
    assert.equal(orderResponse.body.order.keyId, "rzp_test_synthetic");
    assert.equal(orders.get(purchase.paymentOrderId).amount, 17525);
    assert.equal(purchase.packageSnapshot.price, 175.25);
});

test("successful checkout verification records payment and credits sessions once", async () => {
    const purchase = await createPendingPurchase();
    const orderResponse = await createOrderFor(purchase._id);
    const orderId = orderResponse.body.order.id;
    const paymentId = "pay_checkout_success";
    payments.set(paymentId, {
        id: paymentId,
        order_id: orderId,
        amount: 12550,
        currency: "INR",
        status: "captured"
    });
    const body = {
        purchaseId: purchase._id.toString(),
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: orderPaymentSignature(orderId, paymentId)
    };

    const first = response();
    await verifyRazorpayPayment(makeRequest(body), first);
    const second = response();
    await verifyRazorpayPayment(makeRequest(body), second);
    const saved = await ClientPackagePurchase.findById(purchase._id);

    assert.equal(first.statusCode, 200);
    assert.equal(second.statusCode, 200);
    assert.equal(saved.status, "paid");
    assert.equal(saved.paymentId, paymentId);
    assert.equal(saved.remainingSessions, 5);
    assert.equal(await Invoice.countDocuments({ purchase: purchase._id }), 1);
    const analytics = await require("../services/therapistAnalyticsService")
        .getTherapistAnalytics(therapist._id, { range: "7d" }, false);
    assert.equal(analytics.overview.totalRevenue, 125.5);
});

test("invalid checkout signature cannot activate a package", async () => {
    const purchase = await createPendingPurchase();
    const orderResponse = await createOrderFor(purchase._id);
    const paymentId = "pay_invalid_signature";
    const result = response();

    await verifyRazorpayPayment(makeRequest({
        purchaseId: purchase._id.toString(),
        razorpay_order_id: orderResponse.body.order.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: "0".repeat(64)
    }), result);

    assert.equal(result.statusCode, 400);
    assert.equal((await ClientPackagePurchase.findById(purchase._id)).status, "pending");
});

test("captured webhook is idempotent and grants sessions exactly once", async () => {
    const purchase = await createPendingPurchase();
    const orderResponse = await createOrderFor(purchase._id);
    const orderId = orderResponse.body.order.id;
    const payment = {
        id: "pay_webhook_success",
        order_id: orderId,
        amount: 12550,
        currency: "INR",
        status: "captured",
        captured: true
    };
    const event = {
        event: "payment.captured",
        payload: { payment: { entity: payment } }
    };

    const first = await signedWebhook(event, "event_package_paid");
    const duplicate = await signedWebhook(event, "event_package_paid");
    const saved = await ClientPackagePurchase.findById(purchase._id);

    assert.deepEqual([first.statusCode, duplicate.statusCode], [200, 200]);
    assert.equal(saved.status, "paid");
    assert.equal(saved.remainingSessions, 5);
    assert.equal(saved.paymentId, payment.id);
    assert.equal(await Invoice.countDocuments({ purchase: purchase._id }), 1);
});

test("failed payment is recorded and the same purchase can retry", async () => {
    const purchase = await createPendingPurchase();
    const orderResponse = await createOrderFor(purchase._id);
    const event = {
        event: "payment.failed",
        payload: {
            payment: {
                entity: {
                    id: "pay_failed_attempt",
                    order_id: orderResponse.body.order.id,
                    status: "failed",
                    error_code: "PAYMENT_FAILED",
                    error_description: "Synthetic failure"
                }
            }
        }
    };
    const failure = await signedWebhook(event, "event_package_failed");
    const failed = await ClientPackagePurchase.findById(purchase._id);
    const retry = await createOrderFor(purchase._id);

    assert.equal(failure.statusCode, 200);
    assert.equal(failed.status, "failed");
    assert.equal(failed.paymentFailure.paymentId, "pay_failed_attempt");
    assert.equal(retry.statusCode, 200);
    assert.equal(retry.body.order.id, orderResponse.body.order.id);
    assert.equal((await ClientPackagePurchase.findById(purchase._id)).status, "pending");
});

test("webhook amount mismatch and invalid signature do not credit sessions", async () => {
    const purchase = await createPendingPurchase();
    const orderResponse = await createOrderFor(purchase._id);
    const event = {
        event: "payment.captured",
        payload: {
            payment: {
                entity: {
                    id: "pay_webhook_wrong_amount",
                    order_id: orderResponse.body.order.id,
                    amount: 1,
                    currency: "INR",
                    status: "captured",
                    captured: true
                }
            }
        }
    };
    const rawBody = Buffer.from(JSON.stringify(event));
    const invalid = response();
    await handleRazorpayWebhook({
        body: event,
        rawBody,
        headers: {
            "x-razorpay-signature": "0".repeat(64),
            "x-razorpay-event-id": "event_invalid_signature"
        }
    }, invalid);
    const wrongAmount = await signedWebhook(event, "event_wrong_amount");

    assert.equal(invalid.statusCode, 400);
    assert.equal(wrongAmount.statusCode, 400);
    assert.equal((await ClientPackagePurchase.findById(purchase._id)).status, "pending");
});

test("subscription creation validates the configured plan and prevents duplicates", async () => {
    const first = response();
    await createRazorpaySubscription(
        { body: { tier: "professional" }, therapistId: therapist._id },
        first
    );
    const repeated = response();
    await createRazorpaySubscription(
        { body: { tier: "professional" }, therapistId: therapist._id },
        repeated
    );

    assert.equal(first.statusCode, 201);
    assert.equal(repeated.statusCode, 200);
    assert.equal(createdSubscriptionCount, 1);
    assert.equal(subscriptionCreateInput.plan_id, process.env.RAZORPAY_PLAN_PROFESSIONAL_ID);
    assert.equal(subscriptionCreateInput.total_count, 1200);
    assert.equal(repeated.body.subscription.id, "sub_synthetic_1");
    assert.equal(
        (await Subscription.findOne({ therapist: therapist._id })).tier,
        "free"
    );
});

test("concurrent subscription creation claims only one Razorpay subscription", async () => {
    const responses = await Promise.all(
        [1, 2].map(async () => {
            const result = response();
            await createRazorpaySubscription(
                { body: { tier: "premium" }, therapistId: therapist._id },
                result
            );
            return result;
        })
    );

    assert.equal(createdSubscriptionCount, 1);
    assert.equal(
        responses.filter((result) => [200, 201].includes(result.statusCode)).length,
        1
    );
    assert.equal(responses.filter((result) => result.statusCode === 409).length, 1);
});

test("subscription creation stays unavailable until a Dashboard plan ID exists", async () => {
    delete process.env.RAZORPAY_PLAN_PREMIUM_ID;
    const result = response();
    await createRazorpaySubscription(
        { body: { tier: "premium" }, therapistId: therapist._id },
        result
    );
    process.env.RAZORPAY_PLAN_PREMIUM_ID = "plan_premium_synthetic";

    assert.equal(result.statusCode, 503);
    assert.equal(result.body.code, "SUBSCRIPTION_BILLING_NOT_CONFIGURED");
    assert.equal(createdSubscriptionCount, 0);
});

test("subscription signatures use payment ID followed by the stored subscription ID", () => {
    const subscriptionId = "sub_signature_order";
    const paymentId = "pay_signature_order";
    const validSignature = subscriptionPaymentSignature(
        subscriptionId,
        paymentId
    );
    const reversedSignature = crypto
        .createHmac("sha256", paymentSecret)
        .update(`${subscriptionId}|${paymentId}`)
        .digest("hex");

    assert.equal(
        verifySubscriptionSignature(
            subscriptionId,
            paymentId,
            validSignature
        ),
        true
    );
    assert.equal(
        verifySubscriptionSignature(
            subscriptionId,
            paymentId,
            reversedSignature
        ),
        false
    );
});

test("subscription verification rejects invalid signatures without changing state and activates a verified captured plan", async () => {
    const created = response();
    await createRazorpaySubscription(
        { body: { tier: "professional" }, therapistId: therapist._id },
        created
    );
    providerSubscription = {
        ...providerSubscription,
        status: "active",
        current_start: Math.floor(Date.now() / 1000),
        current_end: Math.floor(Date.now() / 1000) + 30 * 86400
    };
    const paymentId = "pay_subscription_first";
    payments.set(paymentId, {
        id: paymentId,
        subscription_id: providerSubscription.id,
        amount: 49900,
        currency: "INR",
        status: "captured",
        created_at: Math.floor(Date.now() / 1000)
    });
    const invalid = response();
    await verifyRazorpaySubscription({
        therapistId: therapist._id,
        body: {
            razorpay_subscription_id: providerSubscription.id,
            razorpay_payment_id: paymentId,
            razorpay_signature: crypto
                .createHmac("sha256", paymentSecret)
                .update(`${providerSubscription.id}|${paymentId}`)
                .digest("hex")
        }
    }, invalid);
    const afterInvalidSignature = await Subscription.findOne({
        therapist: therapist._id
    });
    assert.equal(invalid.statusCode, 400);
    assert.equal(afterInvalidSignature.status, "pending");
    assert.equal(afterInvalidSignature.tier, "free");
    assert.equal(afterInvalidSignature.billingHistory.length, 0);

    const verified = response();
    await verifyRazorpaySubscription({
        therapistId: therapist._id,
        body: {
            razorpay_subscription_id: providerSubscription.id,
            razorpay_payment_id: paymentId,
            razorpay_signature: subscriptionPaymentSignature(
                providerSubscription.id,
                paymentId
            )
        }
    }, verified);
    const saved = await Subscription.findOne({ therapist: therapist._id });

    assert.equal(verified.statusCode, 200);
    assert.equal(verified.body.activated, true);
    assert.equal(saved.tier, "professional");
    assert.equal(saved.status, "active");
    assert.equal(saved.billingHistory.length, 1);
    assert.equal(resolveEffectiveTier(saved.toObject()).id, "professional");
});

test("captured Premium subscription resynchronizes a stale cancelled record when payment omits subscription_id", async () => {
    const created = response();
    await createRazorpaySubscription(
        { body: { tier: "premium" }, therapistId: therapist._id },
        created
    );
    providerSubscription = {
        ...providerSubscription,
        status: "active",
        cancel_at_cycle_end: 0,
        current_start: Math.floor(Date.now() / 1000),
        current_end: Math.floor(Date.now() / 1000) + 30 * 86400
    };
    await Subscription.updateOne(
        { therapist: therapist._id },
        {
            $set: {
                tier: "free",
                status: "cancelled",
                razorpayStatus: "cancelled",
                cancelledAt: new Date(),
                endDate: new Date(),
                cancelAtCycleEnd: true
            }
        }
    );
    const paymentId = "pay_premium_first";
    payments.set(paymentId, {
        id: paymentId,
        amount: 99900,
        currency: "INR",
        status: "captured",
        created_at: Math.floor(Date.now() / 1000)
    });

    const verified = response();
    await verifyRazorpaySubscription({
        therapistId: therapist._id,
        body: {
            razorpay_subscription_id: providerSubscription.id,
            razorpay_payment_id: paymentId,
            razorpay_signature: subscriptionPaymentSignature(
                providerSubscription.id,
                paymentId
            )
        }
    }, verified);
    const saved = await Subscription.findOne({ therapist: therapist._id });

    assert.equal(verified.statusCode, 200);
    assert.equal(verified.body.activated, true);
    assert.equal(saved.tier, "premium");
    assert.equal(saved.status, "active");
    assert.equal(saved.cancelledAt, null);
    assert.equal(saved.endDate, null);
    assert.equal(saved.cancelAtCycleEnd, false);
    assert.equal(saved.razorpayPlanId, process.env.RAZORPAY_PLAN_PREMIUM_ID);
    assert.equal(saved.billingHistory.length, 1);
    assert.equal(saved.billingHistory[0].status, "captured");
    assert.equal(saved.billingHistory[0].amount, 99900);
    assert.equal(resolveEffectiveTier(saved.toObject()).id, "premium");
});

test("reconciliation restores an existing pending Premium subscription from its paid invoice", async () => {
    const { now, paymentId } =
        await createPaidPremiumSubscriptionFixture();

    const firstSync = response();
    await reconcileRazorpaySubscription(
        { therapistId: therapist._id },
        firstSync
    );
    const secondSync = response();
    await reconcileRazorpaySubscription(
        { therapistId: therapist._id },
        secondSync
    );
    const refreshed = response();
    await getMySubscription({ therapistId: therapist._id }, refreshed);
    const saved = await Subscription.findOne({ therapist: therapist._id });

    assert.equal(firstSync.statusCode, 200);
    assert.equal(secondSync.statusCode, 200);
    assert.equal(createdSubscriptionCount, 1);
    assert.equal(refreshed.statusCode, 200);
    assert.equal(refreshed.body.effectiveTier.id, "premium");
    assert.equal(saved.therapist.toString(), therapist._id.toString());
    assert.equal(saved.razorpaySubscriptionId, providerSubscription.id);
    assert.equal(saved.razorpayPlanId, process.env.RAZORPAY_PLAN_PREMIUM_ID);
    assert.equal(saved.tier, "premium");
    assert.equal(saved.status, "active");
    assert.equal(saved.razorpayStatus, "active");
    assert.equal(saved.startDate.getTime(), now * 1000);
    assert.equal(saved.renewalDate.getTime(), (now + 30 * 86400) * 1000);
    assert.equal(saved.billingHistory.length, 1);
    assert.equal(saved.billingHistory[0].paymentId, paymentId);
    assert.equal(saved.billingHistory[0].amount, 99900);
    assert.equal(saved.billingHistory[0].currency, "INR");
});

test("concurrent duplicate reconciliation requests are serialized", async () => {
    const { paymentId } = await createPaidPremiumSubscriptionFixture();
    const originalFetch = razorpay.subscriptions.fetch;
    const fetchStarted = deferred();
    const fetchGate = deferred();
    let subscriptionFetchCount = 0;
    razorpay.subscriptions.fetch = async (id) => {
        subscriptionFetchCount += 1;
        if (subscriptionFetchCount === 1) {
            fetchStarted.resolve();
            await fetchGate.promise;
        }
        return originalFetch(id);
    };

    const firstSync = response();
    const firstOperation = reconcileRazorpaySubscription(
        { therapistId: therapist._id },
        firstSync
    );
    try {
        await fetchStarted.promise;
        const duplicateSync = response();
        await reconcileRazorpaySubscription(
            { therapistId: therapist._id },
            duplicateSync
        );
        fetchGate.resolve();
        await firstOperation;

        const saved = await Subscription.findOne({
            therapist: therapist._id
        });
        assert.equal(firstSync.statusCode, 200);
        assert.equal(duplicateSync.statusCode, 409);
        assert.equal(subscriptionFetchCount, 1);
        assert.equal(createdSubscriptionCount, 1);
        assert.equal(orders.size, 0);
        assert.equal(saved.status, "active");
        assert.equal(saved.razorpayPaymentId, paymentId);
        assert.equal(saved.billingHistory.length, 1);
        assert.equal(saved.billingHistory[0].paymentId, paymentId);
    } finally {
        fetchGate.resolve();
        razorpay.subscriptions.fetch = originalFetch;
        await firstOperation;
    }
});

test("stale reconciliation cannot overwrite a successful concurrent webhook", async () => {
    const { now, paymentId } =
        await createPaidPremiumSubscriptionFixture();
    const originalFetch = razorpay.subscriptions.fetch;
    const fetchStarted = deferred();
    const fetchGate = deferred();
    let subscriptionFetchCount = 0;
    razorpay.subscriptions.fetch = async (id) => {
        subscriptionFetchCount += 1;
        if (subscriptionFetchCount === 1) {
            fetchStarted.resolve();
            await fetchGate.promise;
        }
        return originalFetch(id);
    };

    const reconciliation = response();
    const reconciliationOperation = reconcileRazorpaySubscription(
        { therapistId: therapist._id },
        reconciliation
    );
    try {
        await fetchStarted.promise;
        const webhookPaymentId = "pay_webhook_during_reconciliation";
        const webhook = await signedWebhook({
            event: "subscription.charged",
            payload: {
                subscription: {
                    entity: { id: providerSubscription.id }
                },
                payment: {
                    entity: {
                        id: webhookPaymentId,
                        subscription_id: providerSubscription.id,
                        amount: 99900,
                        currency: "INR",
                        status: "captured",
                        captured: true,
                        created_at: now + 1
                    }
                }
            }
        }, "event_webhook_during_reconciliation");

        fetchGate.resolve();
        await reconciliationOperation;
        const saved = await Subscription.findOne({
            therapist: therapist._id
        });

        assert.equal(webhook.statusCode, 200);
        assert.equal(reconciliation.statusCode, 409);
        assert.equal(saved.status, "active");
        assert.equal(saved.tier, "premium");
        assert.equal(saved.razorpayPaymentId, webhookPaymentId);
        assert.ok(saved.subscriptionWebhookEventIds.includes(
            "event_webhook_during_reconciliation"
        ));
        assert.ok(saved.billingHistory.some((entry) =>
            entry.paymentId === webhookPaymentId &&
            entry.status === "captured"
        ));
        assert.equal(saved.billingHistory.some((entry) =>
            entry.paymentId === paymentId
        ), false);
        assert.equal(createdSubscriptionCount, 1);
        assert.equal(orders.size, 0);
        assert.equal(subscriptionFetchCount, 2);
    } finally {
        fetchGate.resolve();
        razorpay.subscriptions.fetch = originalFetch;
        await reconciliationOperation;
    }
});

test("reconciliation rejects wrong ownership, plan and invoice amount without changing pending state", async () => {
    const created = response();
    await createRazorpaySubscription(
        { body: { tier: "premium" }, therapistId: therapist._id },
        created
    );
    const otherTherapistId = new mongoose.Types.ObjectId().toString();
    const rejected = async () => {
        const result = response();
        await reconcileRazorpaySubscription(
            { therapistId: therapist._id },
            result
        );
        assert.equal(result.statusCode, 409);
        const saved = await Subscription.findOne({ therapist: therapist._id });
        assert.equal(saved.status, "pending");
        assert.equal(saved.tier, "free");
        assert.equal(saved.billingHistory.length, 0);
    };

    providerSubscription = {
        ...providerSubscription,
        status: "active",
        notes: {
            ...providerSubscription.notes,
            therapistId: otherTherapistId
        }
    };
    await rejected();

    providerSubscription = {
        ...providerSubscription,
        notes: {
            ...providerSubscription.notes,
            therapistId: therapist._id.toString()
        },
        plan_id: "plan_wrong"
    };
    await rejected();

    providerSubscription = {
        ...providerSubscription,
        plan_id: process.env.RAZORPAY_PLAN_PREMIUM_ID
    };
    providerInvoices = [{
        id: "inv_wrong_amount",
        subscription_id: providerSubscription.id,
        payment_id: "pay_wrong_amount",
        status: "paid",
        amount: 999,
        amount_paid: 999,
        currency: "INR",
        paid_at: Math.floor(Date.now() / 1000)
    }];
    await rejected();
});

test("subscription verification rejects mismatched provider fields without activating or recording payment", async () => {
    const created = response();
    await createRazorpaySubscription(
        { body: { tier: "premium" }, therapistId: therapist._id },
        created
    );
    const activeSubscription = {
        ...providerSubscription,
        status: "active"
    };
    const paymentId = "pay_premium_mismatch";
    const basePayment = {
        id: paymentId,
        subscription_id: activeSubscription.id,
        amount: 99900,
        currency: "INR",
        status: "captured"
    };
    const failures = [
        {
            check: "planIdMatches",
            subscription: { plan_id: "plan_other" }
        },
        {
            check: "paymentSubscriptionIdMatches",
            payment: { subscription_id: "sub_other" }
        },
        {
            check: "amountMatchesPaise",
            payment: { amount: 999 }
        },
        {
            check: "currencyIsINR",
            payment: { currency: "USD" }
        },
        {
            check: "paymentStatusAccepted",
            payment: { status: "failed" }
        }
    ];
    const originalConsoleWarn = console.warn;
    const diagnosticLogs = [];
    console.warn = (...args) => diagnosticLogs.push(args);
    try {
        for (const [index, failure] of failures.entries()) {
            providerSubscription = {
                ...activeSubscription,
                ...failure.subscription
            };
            payments.set(paymentId, {
                ...basePayment,
                ...failure.payment
            });
            const result = response();
            await verifyRazorpaySubscription({
                therapistId: therapist._id,
                body: {
                    razorpay_subscription_id: activeSubscription.id,
                    razorpay_payment_id: paymentId,
                    razorpay_signature: subscriptionPaymentSignature(
                        activeSubscription.id,
                        paymentId
                    )
                }
            }, result);

            assert.equal(result.statusCode, 400, failure.check);
            assert.equal(diagnosticLogs[index][0],
                "Razorpay subscription verification checks:");
            assert.equal(diagnosticLogs[index][1][failure.check], "FAIL");
            const saved = await Subscription.findOne({ therapist: therapist._id });
            assert.equal(saved.tier, "free");
            assert.equal(saved.status, "pending");
            assert.equal(saved.billingHistory.length, 0);
        }
    } finally {
        console.warn = originalConsoleWarn;
    }

    const diagnosticText = JSON.stringify(diagnosticLogs);
    assert.equal(diagnosticLogs.length, failures.length);
    assert.equal(diagnosticText.includes(activeSubscription.id), false);
    assert.equal(diagnosticText.includes(paymentId), false);
    assert.equal(diagnosticText.includes(paymentSecret), false);
});

test("subscription verification logs safe Razorpay provider diagnostics without activating on fetch failure", async () => {
    const created = response();
    await createRazorpaySubscription(
        { body: { tier: "professional" }, therapistId: therapist._id },
        created
    );
    const paymentId = "pay_diagnostic_sensitive";
    const rawSignature = "c".repeat(64);
    const description = [
        `Provider rejected ${providerSubscription.id} and ${paymentId}`,
        `key_secret=${paymentSecret}`,
        `signature=${rawSignature}`,
        "email=therapist@example.test"
    ].join("; ");
    payments.set(paymentId, {
        id: paymentId,
        subscription_id: providerSubscription.id,
        amount: 49900,
        currency: "INR",
        status: "captured"
    });
    razorpay.subscriptions.fetch = async () => {
        throw {
            statusCode: 404,
            error: {
                code: "BAD_REQUEST_ERROR",
                description
            }
        };
    };

    const originalConsoleError = console.error;
    const loggedErrors = [];
    console.error = (...args) => loggedErrors.push(args);
    const result = response();
    try {
        await verifyRazorpaySubscription({
            therapistId: therapist._id,
            body: {
                razorpay_subscription_id: providerSubscription.id,
                razorpay_payment_id: paymentId,
                razorpay_signature: subscriptionPaymentSignature(
                    providerSubscription.id,
                    paymentId
                )
            }
        }, result);
    } finally {
        console.error = originalConsoleError;
    }

    const loggedError = loggedErrors.find(
        ([message]) => message === "Verify Razorpay Subscription Error:"
    );
    assert.ok(loggedError);
    const [, diagnostics] = loggedError;
    const saved = await Subscription.findOne({ therapist: therapist._id });
    const serializedDiagnostics = JSON.stringify(diagnostics);

    assert.equal(result.statusCode, 500);
    assert.equal(diagnostics.operation, "subscriptions.fetch");
    assert.equal(diagnostics.httpStatus, 404);
    assert.equal(diagnostics.razorpayCode, "BAD_REQUEST_ERROR");
    assert.ok(diagnostics.message.includes("Provider rejected"));
    assert.ok(diagnostics.razorpayDescription.includes("Provider rejected"));
    assert.ok(diagnostics.stack.includes("RazorpayApiError"));
    assert.equal(saved.tier, "free");
    assert.equal(saved.status, "pending");
    assert.equal(saved.billingHistory.length, 0);
    for (const sensitiveValue of [
        providerSubscription.id,
        paymentId,
        paymentSecret,
        rawSignature,
        "therapist@example.test"
    ]) {
        assert.equal(serializedDiagnostics.includes(sensitiveValue), false);
    }
});

test("subscription authorization remains pending until provider activation", async () => {
    const created = response();
    await createRazorpaySubscription(
        { body: { tier: "premium" }, therapistId: therapist._id },
        created
    );
    const paymentId = "pay_subscription_authorized";
    payments.set(paymentId, {
        id: paymentId,
        subscription_id: providerSubscription.id,
        amount: 99900,
        currency: "INR",
        status: "authorized"
    });
    const result = response();
    await verifyRazorpaySubscription({
        therapistId: therapist._id,
        body: {
            razorpay_subscription_id: providerSubscription.id,
            razorpay_payment_id: paymentId,
            razorpay_signature: subscriptionPaymentSignature(
                providerSubscription.id,
                paymentId
            )
        }
    }, result);

    assert.equal(result.statusCode, 200);
    assert.equal(result.body.activated, false);
    assert.equal(
        (await Subscription.findOne({ therapist: therapist._id })).tier,
        "free"
    );
});

test("invalid signed subscription webhook cannot activate or record history", async () => {
    const created = response();
    await createRazorpaySubscription(
        { body: { tier: "premium" }, therapistId: therapist._id },
        created
    );
    providerSubscription = { ...providerSubscription, status: "active" };
    const event = {
        event: "subscription.activated",
        payload: {
            subscription: {
                entity: { id: providerSubscription.id }
            }
        }
    };
    const rawBody = Buffer.from(JSON.stringify(event));
    const result = response();
    await handleRazorpayWebhook({
        body: event,
        rawBody,
        headers: {
            "x-razorpay-signature": "0".repeat(64),
            "x-razorpay-event-id": "event_subscription_invalid_signature"
        }
    }, result);
    const saved = await Subscription.findOne({ therapist: therapist._id });

    assert.equal(result.statusCode, 400);
    assert.equal(saved.status, "pending");
    assert.equal(saved.tier, "free");
    assert.equal(saved.billingHistory.length, 0);
});

test("subscription lifecycle webhook rejects a different therapist recorded in provider notes", async () => {
    const created = response();
    await createRazorpaySubscription(
        { body: { tier: "premium" }, therapistId: therapist._id },
        created
    );
    providerSubscription = {
        ...providerSubscription,
        status: "active",
        notes: {
            ...providerSubscription.notes,
            therapistId: new mongoose.Types.ObjectId().toString()
        }
    };
    const result = await signedWebhook({
        event: "subscription.activated",
        payload: {
            subscription: {
                entity: { id: providerSubscription.id }
            }
        }
    }, "event_subscription_wrong_owner");
    const saved = await Subscription.findOne({ therapist: therapist._id });

    assert.equal(result.statusCode, 400);
    assert.equal(saved.status, "pending");
    assert.equal(saved.tier, "free");
    assert.equal(saved.billingHistory.length, 0);
});

test("authenticated and pending lifecycle events remain on the Free tier", async () => {
    const created = response();
    await createRazorpaySubscription(
        { body: { tier: "premium" }, therapistId: therapist._id },
        created
    );
    providerSubscription = {
        ...providerSubscription,
        status: "authenticated"
    };
    const authenticated = await signedWebhook({
        event: "subscription.authenticated",
        payload: {
            subscription: {
                entity: { id: providerSubscription.id }
            }
        }
    }, "event_subscription_authenticated");

    providerSubscription = {
        ...providerSubscription,
        status: "pending"
    };
    const pending = await signedWebhook({
        event: "subscription.pending",
        payload: {
            subscription: {
                entity: { id: providerSubscription.id }
            }
        }
    }, "event_subscription_pending");
    const saved = await Subscription.findOne({ therapist: therapist._id });

    assert.equal(authenticated.statusCode, 200);
    assert.equal(pending.statusCode, 200);
    assert.equal(saved.status, "pending");
    assert.equal(saved.tier, "free");
});

test("signed activation webhook is idempotent and records renewal payments", async () => {
    const created = response();
    await createRazorpaySubscription(
        { body: { tier: "professional" }, therapistId: therapist._id },
        created
    );
    providerSubscription = {
        ...providerSubscription,
        status: "active",
        current_start: Math.floor(Date.now() / 1000),
        current_end: Math.floor(Date.now() / 1000) + 30 * 86400
    };
    await Subscription.updateOne(
        { therapist: therapist._id },
        {
            $set: {
                tier: "free",
                status: "cancelled",
                razorpayStatus: "cancelled",
                cancelledAt: new Date(),
                endDate: new Date(),
                cancelAtCycleEnd: true
            }
        }
    );
    const activation = {
        event: "subscription.activated",
        payload: {
            subscription: {
                entity: { id: providerSubscription.id }
            }
        }
    };
    const [first, duplicate] = await Promise.all([
        signedWebhook(activation, "event_subscription_active"),
        signedWebhook(activation, "event_subscription_active")
    ]);
    const renewalPayment = {
        id: "pay_subscription_renewal",
        amount: 49900,
        currency: "INR",
        status: "captured",
        captured: true,
        created_at: Math.floor(Date.now() / 1000)
    };
    const charged = await signedWebhook({
        event: "subscription.charged",
        payload: {
            subscription: { entity: { id: providerSubscription.id } },
            payment: { entity: renewalPayment }
        }
    }, "event_subscription_charged");
    const duplicateCharge = await signedWebhook({
        event: "subscription.charged",
        payload: {
            subscription: { entity: { id: providerSubscription.id } },
            payment: { entity: renewalPayment }
        }
    }, "event_subscription_charged");
    const repeatedPayment = await signedWebhook({
        event: "subscription.charged",
        payload: {
            subscription: { entity: { id: providerSubscription.id } },
            payment: { entity: renewalPayment }
        }
    }, "event_subscription_charged_repeated");
    const saved = await Subscription.findOne({ therapist: therapist._id });

    assert.equal(first.statusCode, 200);
    assert.equal(duplicate.statusCode, 200);
    assert.equal(charged.statusCode, 200);
    assert.equal(duplicateCharge.statusCode, 200);
    assert.equal(repeatedPayment.statusCode, 200);
    assert.equal(saved.tier, "professional");
    assert.equal(saved.status, "active");
    assert.equal(saved.cancelledAt, null);
    assert.equal(saved.endDate, null);
    assert.equal(saved.cancelAtCycleEnd, false);
    assert.equal(saved.billingHistory.length, 1);
    assert.equal(saved.billingHistory[0].paymentId, renewalPayment.id);
    assert.ok(saved.renewalDate);
});

test("failed renewal is recorded, and halted provider state removes paid entitlement", async () => {
    const created = response();
    await createRazorpaySubscription(
        { body: { tier: "professional" }, therapistId: therapist._id },
        created
    );
    providerSubscription = { ...providerSubscription, status: "active" };
    await signedWebhook({
        event: "subscription.activated",
        payload: { subscription: { entity: { id: providerSubscription.id } } }
    }, "event_activate_for_failure");

    const failedPayment = {
        id: "pay_subscription_failed",
        subscription_id: providerSubscription.id,
        amount: 49900,
        currency: "INR",
        status: "failed"
    };
    const activeFailure = await signedWebhook({
        event: "payment.failed",
        payload: { payment: { entity: failedPayment } }
    }, "event_failed_active");
    let saved = await Subscription.findOne({ therapist: therapist._id });
    assert.equal(activeFailure.statusCode, 200);
    assert.equal(saved.status, "active");
    assert.equal(saved.billingHistory[0].status, "failed");

    providerSubscription = { ...providerSubscription, status: "halted" };
    const halted = await signedWebhook({
        event: "subscription.halted",
        payload: { subscription: { entity: { id: providerSubscription.id } } }
    }, "event_subscription_halted");
    saved = await Subscription.findOne({ therapist: therapist._id });
    assert.equal(halted.statusCode, 200);
    assert.equal(saved.status, "halted");
    assert.equal(saved.tier, "free");
    assert.equal(resolveEffectiveTier(saved.toObject()).id, "free");
});

test("backend feature entitlement follows verified subscription state", async () => {
    const sub = await Subscription.create({
        therapist: therapist._id,
        tier: "professional",
        status: "pending",
        paymentProvider: "razorpay",
        requestedTier: "professional"
    });
    const request = { therapistId: therapist._id };
    const blockedResponse = response();
    let nextCalled = false;
    await requireFeature("analytics.advanced")(
        request,
        blockedResponse,
        () => {
            nextCalled = true;
        }
    );
    assert.equal(blockedResponse.statusCode, 403);
    assert.equal(nextCalled, false);

    sub.status = "active";
    await sub.save();
    const allowedResponse = response();
    await requireFeature("analytics.advanced")(
        request,
        allowedResponse,
        () => {
            nextCalled = true;
        }
    );
    assert.equal(nextCalled, true);
});

test("subscription cancellation schedules renewal-end cancellation and webhook completes it", async () => {
    const created = response();
    await createRazorpaySubscription(
        { body: { tier: "professional" }, therapistId: therapist._id },
        created
    );
    providerSubscription = {
        ...providerSubscription,
        status: "active",
        current_end: Math.floor(Date.now() / 1000) + 86400
    };
    await signedWebhook({
        event: "subscription.activated",
        payload: { subscription: { entity: { id: providerSubscription.id } } }
    }, "event_activate_for_cancel");

    const cancelled = response();
    await cancelSubscription({ therapistId: therapist._id }, cancelled);
    let saved = await Subscription.findOne({ therapist: therapist._id });
    assert.equal(cancelled.statusCode, 200);
    assert.deepEqual(cancellationArguments, {
        id: providerSubscription.id,
        cancelAtCycleEnd: true
    });
    assert.equal(saved.status, "active");
    assert.equal(saved.cancelAtCycleEnd, true);

    providerSubscription = { ...providerSubscription, status: "cancelled" };
    const event = await signedWebhook({
        event: "subscription.cancelled",
        payload: { subscription: { entity: { id: providerSubscription.id } } }
    }, "event_subscription_cancelled");
    saved = await Subscription.findOne({ therapist: therapist._id });
    assert.equal(event.statusCode, 200);
    assert.equal(saved.status, "cancelled");
    assert.equal(saved.tier, "free");
    assert.equal(resolveEffectiveTier(saved.toObject()).id, "free");
});
