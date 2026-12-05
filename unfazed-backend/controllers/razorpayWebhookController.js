
const crypto = require("crypto");

const ClientPackagePurchase = require("../models/ClientPackagePurchase");

const {
    createInvoiceForPurchase
} = require("../services/invoiceService");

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

        // ======================================
        // HANDLE PAYMENT FAILED EVENT
        // ======================================

        if (event === "payment.failed") {
            console.log(
                "Razorpay payment failure event received"
            );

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
            console.error(
                "Purchase not found for order:",
                orderId
            );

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

            console.error(
                "Payment conflict detected:",
                orderId
            );

            return res.status(409).json({
                message: "Purchase was already paid using another payment"
            });
        }

        if (purchase.status !== "pending") {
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
            console.error(
                "Payment amount mismatch:",
                orderId
            );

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
            console.error(
                "Payment currency mismatch:",
                orderId
            );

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
            console.error(
                "Invalid package snapshot:",
                orderId
            );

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
                    status: "pending",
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
                    new: true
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

        const invoice = await createInvoiceForPurchase(
            updatedPurchase
        );

        console.log(
            "Razorpay webhook: package activated and invoice created",
            updatedPurchase._id,
            invoice._id
        );

        return res.status(200).json({
            message: "Payment verified, package activated and invoice generated successfully"
        });

    } catch (error) {
        console.error(
            "Razorpay webhook error:",
            error.message
        );

        return res.status(500).json({
            message: "Webhook processing failed"
        });
    }
};


// ==========================================
// EXPORT CONTROLLER
// ==========================================

module.exports = {
    handleRazorpayWebhook
};
