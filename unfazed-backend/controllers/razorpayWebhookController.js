
const crypto = require("crypto");
const mongoose = require("mongoose");

const ClientPackagePurchase = require("../models/ClientPackagePurchase");
const Invoice = require("../models/Invoice");

const {
    createInvoiceForPurchase
} = require("../services/invoiceService");
const {
    notifyPaymentCaptured
} = require("../services/notificationService");
const {
    SUBSCRIPTION_EVENTS,
    processSubscriptionWebhook,
    getSafeRazorpayErrorDetails
} = require("../services/razorpaySubscriptionService");

const REFUND_EVENTS = new Set([
    "refund.created",
    "refund.processed",
    "refund.failed",
    "refund.speed_changed"
]);
const REFUND_STATUS_PRIORITY = {
    created: 0,
    pending: 1,
    failed: 2,
    processed: 3
};

function getSubscriptionReference(subscriptionId) {
    if (typeof subscriptionId !== "string" || !subscriptionId) return null;
    return crypto.createHash("sha256")
        .update(subscriptionId)
        .digest("hex")
        .slice(0, 12);
}

function getProviderDate(timestamp, fallback) {
    const seconds = Number(timestamp);
    if (!Number.isSafeInteger(seconds) || seconds <= 0) return fallback;
    const date = new Date(seconds * 1000);
    return Number.isNaN(date.getTime()) ? fallback : date;
}

function getRefundStatus(eventName, refundEntity) {
    if (eventName === "refund.processed") return "processed";
    if (eventName === "refund.failed") return "failed";
    if (["created", "pending", "processed", "failed"].includes(refundEntity.status)) {
        return refundEntity.status;
    }
    return eventName === "refund.created" ? "created" : null;
}

function getPurchaseRefundState(purchase, totalAmountPaise) {
    const amountRefunded = purchase.refunds.reduce(
        (total, refund) => refund.status === "processed"
            ? total + Number(refund.amount)
            : total,
        0
    );
    const hasPendingRefund = purchase.refunds.some((refund) =>
        ["created", "pending"].includes(refund.status)
    );
    const hasFailedRefund = purchase.refunds.some((refund) =>
        refund.status === "failed"
    );
    const refundStatus = amountRefunded >= totalAmountPaise
        ? "refunded"
        : amountRefunded > 0
            ? "partially_refunded"
            : hasPendingRefund
                ? "pending"
                : hasFailedRefund
                    ? "failed"
                    : "none";

    return { amountRefunded, refundStatus };
}

async function handleRefundWebhook(req, res, eventName) {
    const refund = req.body?.payload?.refund?.entity;
    const payment = req.body?.payload?.payment?.entity;
    const paymentId = refund?.payment_id;
    const refundId = refund?.id;
    const amount = Number(refund?.amount);

    if (
        !refund ||
        typeof refundId !== "string" ||
        !/^[A-Za-z0-9_-]{1,120}$/.test(refundId) ||
        typeof paymentId !== "string" ||
        !/^[A-Za-z0-9_-]{1,120}$/.test(paymentId) ||
        !Number.isSafeInteger(amount) ||
        amount <= 0 ||
        refund.currency !== "INR"
    ) {
        return res.status(400).json({
            message: "Refund details are missing or invalid"
        });
    }

    if (payment?.captured === false) {
        return res.status(200).json({
            message: "Non-captured payment refund acknowledged"
        });
    }

    if (
        payment?.id &&
        payment.id !== paymentId
    ) {
        return res.status(400).json({
            message: "Refund payment reference is inconsistent"
        });
    }

    const eventId = req.headers?.["x-razorpay-event-id"];
    if (
        eventId !== undefined &&
        (typeof eventId !== "string" ||
            !/^[A-Za-z0-9_-]{1,200}$/.test(eventId))
    ) {
        return res.status(400).json({
            message: "Refund event identifier is invalid"
        });
    }

    const session = await mongoose.startSession();
    let outcome;
    try {
        await session.withTransaction(async () => {
            const purchase = await ClientPackagePurchase.findOne({
                paymentId
            }).session(session);

            if (!purchase) {
                outcome = { status: "missing_purchase" };
                return;
            }

            if (!["paid", "refunded"].includes(purchase.status)) {
                outcome = { status: "purchase_not_paid" };
                return;
            }

            const totalAmountPaise = Math.round(
                Number(purchase.packageSnapshot?.price) * 100
            );
            if (
                !Number.isSafeInteger(totalAmountPaise) ||
                totalAmountPaise <= 0 ||
                (payment?.amount !== undefined &&
                    Number(payment.amount) !== totalAmountPaise) ||
                (payment?.currency &&
                    payment.currency !== purchase.currency) ||
                (payment?.order_id &&
                    payment.order_id !== purchase.paymentOrderId) ||
                (payment?.status &&
                    !["captured", "refunded"].includes(payment.status))
            ) {
                outcome = { status: "payment_mismatch" };
                return;
            }

            if (
                eventId &&
                purchase.refundWebhookEventIds.includes(eventId)
            ) {
                outcome = {
                    status: "duplicate",
                    purchase
                };
                return;
            }

            const incomingStatus = getRefundStatus(eventName, refund);
            if (!incomingStatus) {
                outcome = { status: "invalid_refund_status" };
                return;
            }

            const now = new Date();
            const eventAt = getProviderDate(req.body?.created_at, now);
            const refundCreatedAt = getProviderDate(refund.created_at, eventAt);
            let refundRecord = purchase.refunds.find(
                (entry) => entry.refundId === refundId
            );

            if (!refundRecord) {
                purchase.refunds.push({
                    refundId,
                    amount,
                    currency: refund.currency,
                    status: incomingStatus,
                    createdAt: refundCreatedAt,
                    lastEventAt: eventAt,
                    speedRequested: String(refund.speed_requested || ""),
                    speedProcessed: String(refund.speed_processed || "")
                });
                refundRecord = purchase.refunds[purchase.refunds.length - 1];
            } else {
                if (
                    refundRecord.amount !== amount ||
                    refundRecord.currency !== refund.currency
                ) {
                    outcome = { status: "refund_mismatch" };
                    return;
                }
                if (
                    REFUND_STATUS_PRIORITY[incomingStatus] >=
                    REFUND_STATUS_PRIORITY[refundRecord.status]
                ) {
                    refundRecord.status = incomingStatus;
                }
                refundRecord.lastEventAt = eventAt;
                refundRecord.speedRequested = String(
                    refund.speed_requested || refundRecord.speedRequested || ""
                );
                refundRecord.speedProcessed = String(
                    refund.speed_processed || refundRecord.speedProcessed || ""
                );
            }

            if (eventId) purchase.refundWebhookEventIds.push(eventId);
            if (refundRecord.status === "processed" && !refundRecord.processedAt) {
                refundRecord.processedAt = eventAt;
            }
            if (refundRecord.status === "failed" && !refundRecord.failedAt) {
                refundRecord.failedAt = eventAt;
            }

            const refundState = getPurchaseRefundState(
                purchase,
                totalAmountPaise
            );
            if (refundState.amountRefunded > totalAmountPaise) {
                outcome = { status: "refund_total_exceeded" };
                return;
            }

            purchase.amountRefunded = refundState.amountRefunded;
            purchase.refundStatus = refundState.refundStatus;
            purchase.lastRefundAt = purchase.refunds.reduce(
                (latest, entry) =>
                    entry.status === "processed" &&
                    entry.processedAt &&
                    (!latest || entry.processedAt > latest)
                        ? entry.processedAt
                        : latest,
                null
            );
            if (refundState.amountRefunded >= totalAmountPaise) {
                purchase.status = "refunded";
                purchase.remainingSessions = 0;
            }

            await purchase.save({ session });

            const invoice = await Invoice.findOne({
                purchase: purchase._id
            }).session(session);
            if (invoice) {
                invoice.paymentStatus = purchase.status === "refunded"
                    ? "refunded"
                    : refundState.amountRefunded > 0
                        ? "partially_refunded"
                        : "paid";
                invoice.refundStatus = purchase.refundStatus;
                invoice.refundedAmount = refundState.amountRefunded / 100;
                invoice.netPaidAmount = Math.max(
                    0,
                    Number(invoice.totalAmount) - invoice.refundedAmount
                );
                invoice.lastRefundAt = purchase.lastRefundAt;
                await invoice.save({ session });
            }

            outcome = {
                status: "processed",
                purchase
            };
        }, {
            readPreference: "primary",
            readConcern: { level: "snapshot" },
            writeConcern: { w: "majority" }
        });
    } finally {
        await session.endSession();
    }

    if (outcome?.status === "missing_purchase") {
        return res.status(404).json({
            message: "Purchase record not found for refund"
        });
    }
    if (outcome?.status === "purchase_not_paid") {
        return res.status(409).json({
            message: "Refund does not match a captured purchase"
        });
    }
    if (outcome?.status === "payment_mismatch") {
        return res.status(400).json({
            message: "Refund payment details do not match the purchase"
        });
    }
    if (
        outcome?.status === "invalid_refund_status" ||
        outcome?.status === "refund_mismatch" ||
        outcome?.status === "refund_total_exceeded"
    ) {
        return res.status(400).json({
            message: "Refund state is inconsistent"
        });
    }

    if (outcome?.purchase) {
        await createInvoiceForPurchase(outcome.purchase);
    }

    return res.status(200).json({
        message: outcome?.status === "duplicate"
            ? "Duplicate refund event acknowledged"
            : "Refund event processed"
    });
}

// ==========================================
// VERIFY RAZORPAY WEBHOOK SIGNATURE
// ==========================================

const verifyWebhookSignature = (
    rawBody,
    receivedSignature,
    secret
) => {
    if (
        !Buffer.isBuffer(rawBody) ||
        !receivedSignature ||
        !secret
    ) {
        return false;
    }

    if (!/^[a-f0-9]{64}$/i.test(receivedSignature)) {
        return false;
    }

    const expectedSignature = crypto
        .createHmac("sha256", secret)
        .update(rawBody)
        .digest("hex");

    const expectedBuffer = Buffer.from(
        expectedSignature,
        "hex"
    );

    const receivedBuffer = Buffer.from(
        receivedSignature,
        "hex"
    );

    return (
        expectedBuffer.length === receivedBuffer.length &&
        crypto.timingSafeEqual(
            expectedBuffer,
            receivedBuffer
        )
    );
};


// ==========================================
// HANDLE RAZORPAY WEBHOOK
// ==========================================

const handleRazorpayWebhook = async (req, res) => {
    let eventName = null;
    let subscriptionId = null;
    try {
        const webhookSecret =
            process.env.RAZORPAY_WEBHOOK_SECRET;

        if (!webhookSecret) {
            console.error(
                "Razorpay webhook secret is missing"
            );

            return res.status(500).json({
                message: "Webhook configuration error"
            });
        }

        const rawBody = req.rawBody;

        const receivedSignature =
            req.headers["x-razorpay-signature"];

        // STEP 1: Verify webhook signature
        const isValid = verifyWebhookSignature(
            rawBody,
            receivedSignature,
            webhookSecret
        );

        if (!isValid) {
            console.error(
                "Invalid Razorpay webhook signature"
            );

            return res.status(400).json({
                message: "Invalid webhook signature"
            });
        }

        const event = req.body?.event;
        eventName = typeof event === "string" ? event : null;

        const paymentEntity = req.body?.payload?.payment?.entity;
        const subscriptionEntity = req.body?.payload?.subscription?.entity;
        subscriptionId =
            subscriptionEntity?.id ||
            paymentEntity?.subscription_id ||
            null;
        if (
            typeof event === "string" &&
            event.startsWith("subscription.") ||
            (
                ["payment.authorized", "payment.captured", "payment.failed"].includes(event) &&
                (
                    paymentEntity?.subscription_id ||
                    typeof subscriptionEntity?.id === "string"
                )
            )
        ) {
            const subscriptionRef = getSubscriptionReference(subscriptionId);
            console.info("Razorpay subscription webhook received:", {
                event: eventName,
                subscriptionRef
            });
            const result = await processSubscriptionWebhook(
                event,
                req.body,
                req.headers?.["x-razorpay-event-id"]
            );
            console.info("Razorpay subscription webhook result:", {
                event: eventName,
                subscriptionRef,
                processingResult: result.status,
                databaseUpdate: result.status === "processed"
                    ? "saved"
                    : "not_required",
                subscriptionStatus: result.subscription?.status || null
            });
            if (
                [
                    "invalid_event_id",
                    "missing_subscription",
                    "subscription_mismatch",
                    "payment_mismatch",
                    "ownership_mismatch",
                    "unsupported_provider_status"
                ].includes(result.status)
            ) {
                return res.status(400).json({
                    message: "Subscription event details are invalid"
                });
            }
            if (result.status === "unknown_subscription") {
                return res.status(500).json({
                    message: "Subscription record is not available yet; retry delivery."
                });
            }
            return res.status(200).json({
                message: result.status === "duplicate"
                    ? "Duplicate subscription event acknowledged"
                    : "Subscription event processed"
            });
        }

        if (REFUND_EVENTS.has(event)) {
            return await handleRefundWebhook(req, res, event);
        }

        // ======================================
        // HANDLE PAYMENT FAILED EVENT
        // ======================================

        if (event === "payment.failed") {
            const payment = req.body?.payload?.payment?.entity;
            if (
                payment &&
                typeof payment.order_id === "string" &&
                typeof payment.id === "string"
            ) {
                await ClientPackagePurchase.findOneAndUpdate(
                    {
                        paymentOrderId: payment.order_id,
                        status: "pending"
                    },
                    {
                        $set: {
                            status: "failed",
                            paymentFailure: {
                                paymentId: payment.id,
                                code: String(payment.error_code || "").slice(0, 100),
                                description: String(
                                    payment.error_description ||
                                    payment.error_reason ||
                                    "Payment failed"
                                ).slice(0, 500),
                                occurredAt: getProviderDate(
                                    payment.created_at,
                                    new Date()
                                )
                            }
                        }
                    }
                );
            }

            return res.status(200).json({
                message: "Payment failure event acknowledged"
            });
        }

        // ======================================
        // HANDLE ORDER PAID EVENT
        // ======================================

        // payment.captured is used for package activation.
        // Acknowledge order.paid to avoid duplicate processing.
        if (event === "order.paid") {
            return res.status(200).json({
                message: "Order paid event acknowledged"
            });
        }

        // Ignore unrelated events
        if (event !== "payment.captured") {
            return res.status(200).json({
                message: "Event acknowledged"
            });
        }

        // ======================================
        // STEP 2: GET PAYMENT INFORMATION
        // ======================================

        const payment =
            req.body?.payload?.payment?.entity;

        if (
            !payment ||
            !payment.id ||
            !payment.order_id
        ) {
            return res.status(400).json({
                message: "Payment details are missing"
            });
        }

        if (
            payment.status !== "captured" ||
            payment.captured !== true
        ) {
            return res.status(400).json({
                message: "Payment is not captured"
            });
        }

        const orderId = payment.order_id;
        const paymentId = payment.id;

        // ======================================
        // STEP 3: FIND PURCHASE
        // ======================================

        const purchase = await ClientPackagePurchase.findOne({
            paymentOrderId: orderId
        });

        if (!purchase) {
            console.error("Purchase not found for captured payment event");

            return res.status(404).json({
                message: "Purchase record not found"
            });
        }

        // ======================================
        // STEP 4: CHECK ALREADY PAID PURCHASE
        // ======================================

        if (purchase.status === "paid") {
            if (
                purchase.paymentId === paymentId &&
                purchase.paymentOrderId === orderId
            ) {
                await notifyPaymentCaptured(purchase);
                // Recover invoice if earlier creation failed
                const invoice =
                    await createInvoiceForPurchase(purchase);

                console.log(
                    "Existing payment confirmed. Invoice available:",
                    invoice._id
                );

                return res.status(200).json({
                    message: "Payment already processed and invoice available"
                });
            }

            console.error("Payment conflict detected for captured payment event");

            return res.status(409).json({
                message: "Purchase was already paid using another payment"
            });
        }

        if (!["pending", "failed"].includes(purchase.status)) {
            return res.status(200).json({
                message: "Purchase is not pending"
            });
        }

        // ======================================
        // STEP 5: VERIFY ORDER, AMOUNT AND CURRENCY
        // ======================================

        if (payment.order_id !== purchase.paymentOrderId) {
            return res.status(400).json({
                message: "Payment order ID mismatch"
            });
        }

        const expectedAmount = Math.round(
            Number(purchase.packageSnapshot?.price) * 100
        );

        if (
            !Number.isSafeInteger(expectedAmount) ||
            expectedAmount <= 0 ||
            Number(payment.amount) !== expectedAmount
        ) {
            console.error("Payment amount mismatch for captured payment event");

            return res.status(400).json({
                message: "Payment amount mismatch"
            });
        }

        const expectedCurrency =
            purchase.currency || "INR";

        if (
            payment.currency !== "INR" ||
            expectedCurrency !== "INR"
        ) {
            console.error("Payment currency mismatch for captured payment event");

            return res.status(400).json({
                message: "Payment currency mismatch"
            });
        }

        // ======================================
        // STEP 6: VALIDATE PACKAGE INFORMATION
        // ======================================

        const validityDays = Number(
            purchase.packageSnapshot?.validityDays
        );

        const totalSessions = Number(
            purchase.totalSessions ??
            purchase.packageSnapshot?.sessions
        );

        if (
            !Number.isInteger(validityDays) ||
            validityDays <= 0 ||
            !Number.isInteger(totalSessions) ||
            totalSessions <= 0
        ) {
            console.error("Invalid package snapshot for captured payment event");

            return res.status(400).json({
                message: "Invalid package information"
            });
        }

        // ======================================
        // STEP 7: CALCULATE PACKAGE VALIDITY
        // ======================================

        const startDate = new Date();

        const expiryDate = new Date(startDate);

        expiryDate.setDate(
            expiryDate.getDate() + validityDays
        );

        // ======================================
        // STEP 8: ACTIVATE PACKAGE ATOMICALLY
        // ======================================

        const updatedPurchase =
            await ClientPackagePurchase.findOneAndUpdate(
                {
                    _id: purchase._id,
                    status: { $in: ["pending", "failed"] },
                    paymentOrderId: orderId
                },
                {
                    $set: {
                        status: "paid",
                        paymentId,
                        paymentVerifiedAt: new Date(),
                        startDate,
                        expiryDate,
                        currency: "INR",
                        totalSessions,
                        remainingSessions: totalSessions
                    }
                },
                {
                    returnDocument: "after"
                }
            );

        if (!updatedPurchase) {
            // Another payment flow may have processed it first
            const latestPurchase =
                await ClientPackagePurchase.findById(
                    purchase._id
                );

            if (
                latestPurchase &&
                latestPurchase.status === "paid" &&
                latestPurchase.paymentId === paymentId &&
                latestPurchase.paymentOrderId === orderId
            ) {
                await notifyPaymentCaptured(latestPurchase);
                const invoice =
                    await createInvoiceForPurchase(
                        latestPurchase
                    );

                return res.status(200).json({
                    message: "Payment already processed and invoice available"
                });
            }

            return res.status(409).json({
                message: "Purchase status changed. Please verify the purchase."
            });
        }

        // ======================================
        // STEP 9: CREATE INVOICE
        // ======================================

        await notifyPaymentCaptured(updatedPurchase);

        const invoice = await createInvoiceForPurchase(
            updatedPurchase
        );

        console.info("Razorpay captured payment processed and invoice available");

        return res.status(200).json({
            message: "Payment verified, package activated and invoice generated successfully"
        });

    } catch (error) {
        console.error("Razorpay webhook processing failed:", {
            event: eventName,
            subscriptionRef: getSubscriptionReference(subscriptionId),
            ...getSafeRazorpayErrorDetails(error)
        });

        return res.status(500).json({
            message: "Webhook processing failed"
        });
    }
};


// ==========================================
// EXPORT CONTROLLER
// ==========================================

module.exports = {
    handleRazorpayWebhook,
    handleRefundWebhook,
    verifyWebhookSignature,
    REFUND_EVENTS
};
