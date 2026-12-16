
const crypto = require("crypto");
const mongoose = require("mongoose");

const razorpay = require("../config/razorpay");
const Package = require("../models/Package");
const ClientPackagePurchase = require("../models/ClientPackagePurchase");

const {
    createInvoiceForPurchase
} = require("../services/invoiceService");
const {
    notifyPaymentCaptured
} = require("../services/notificationService");

// ==========================================
// CREATE RAZORPAY PAYMENT ORDER
// ==========================================

const createRazorpayOrder = async (req, res) => {
    try {
        const { purchaseId } = req.body;

        if (
            !purchaseId ||
            !mongoose.Types.ObjectId.isValid(purchaseId)
        ) {
            return res.status(400).json({
                message: "A valid purchase ID is required"
            });
        }

        const purchase = await ClientPackagePurchase.findOne({
            _id: purchaseId,
            client: req.clientId,
            clientAccount: req.clientAccountId,
            therapist: req.therapistId,
            status: { $in: ["pending", "failed"] }
        });

        if (!purchase) {
            return res.status(404).json({
                message: "Pending package purchase not found"
            });
        }

        const selectedPackage = await Package.findOne({
            _id: purchase.package,
            therapist: req.therapistId,
            isActive: true
        });

        if (!selectedPackage) {
            return res.status(400).json({
                message: "This package is no longer available"
            });
        }

        const amountInPaise = Math.round(Number(selectedPackage.price) * 100);

        if (
            !Number.isSafeInteger(amountInPaise) ||
            amountInPaise <= 0
        ) {
            return res.status(400).json({
                message: "Invalid package amount"
            });
        }

        // Reuse the immutable purchase quote when an order already exists.
        if (purchase.paymentOrderId) {
            try {
                const existingOrder = await razorpay.orders.fetch(
                    purchase.paymentOrderId
                );
                const quotedAmount = Math.round(
                    Number(purchase.packageSnapshot.price) * 100
                );

                if (
                    ["created", "attempted"].includes(existingOrder.status) &&
                    existingOrder.amount === quotedAmount &&
                    existingOrder.currency === "INR"
                ) {
                    if (purchase.status === "failed") {
                        purchase.status = "pending";
                        await purchase.save();
                    }
                    return res.status(200).json({
                        message: "Existing payment order retrieved",
                        order: {
                            id: existingOrder.id,
                            amount: existingOrder.amount,
                            currency: existingOrder.currency,
                            keyId: process.env.RAZORPAY_KEY_ID
                        }
                    });
                }
                if (existingOrder.status === "paid") {
                    return res.status(409).json({
                        message: "This Razorpay order is paid and is being confirmed. Refresh purchase history before retrying."
                    });
                }
                if (["created", "attempted"].includes(existingOrder.status)) {
                    return res.status(409).json({
                        message: "The existing Razorpay order does not match the saved purchase price. Please contact support before retrying."
                    });
                }
            } catch (error) {
                console.warn(
                    "Existing Razorpay order could not be reused:",
                    { name: error.name, code: error.code || "UNKNOWN" }
                );
            }
        }

        const order = await razorpay.orders.create({
            amount: amountInPaise,
            currency: "INR",
            receipt: purchase._id.toString(),
            notes: {
                purchaseId: purchase._id.toString(),
                clientId: req.clientId.toString(),
                therapistId: req.therapistId.toString()
            }
        });

        await refreshPendingPurchaseSnapshot(
            purchase,
            selectedPackage,
            order.id
        );

        return res.status(201).json({
            message: "Payment order created successfully",
            order: {
                id: order.id,
                amount: order.amount,
                currency: order.currency,
                keyId: process.env.RAZORPAY_KEY_ID
            }
        });

    } catch (error) {
        console.error("Create Razorpay Order Error:", error);

        return res.status(500).json({
            message: "Unable to create payment order"
        });
    }
};

async function refreshPendingPurchaseSnapshot(
    purchase,
    selectedPackage,
    orderId
) {
    purchase.packageSnapshot = {
        name: selectedPackage.name,
        description: selectedPackage.description,
        price: selectedPackage.price,
        sessions: selectedPackage.sessions,
        validityDays: selectedPackage.validityDays
    };
    purchase.totalSessions = selectedPackage.sessions;
    purchase.remainingSessions = 0;
    purchase.paymentOrderId = orderId;
    purchase.currency = "INR";
    purchase.status = "pending";
    return purchase.save();
}


// ==========================================
// VERIFY PAYMENT AND ACTIVATE PACKAGE
// ==========================================

const verifyRazorpayPayment = async (req, res) => {
    try {
        const {
            purchaseId,
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature
        } = req.body;

        if (
            !purchaseId ||
            !mongoose.Types.ObjectId.isValid(purchaseId) ||
            !razorpay_order_id ||
            !razorpay_payment_id ||
            !razorpay_signature
        ) {
            return res.status(400).json({
                message: "Valid payment verification details are required"
            });
        }

        const purchase = await ClientPackagePurchase.findOne({
            _id: purchaseId,
            client: req.clientId,
            clientAccount: req.clientAccountId,
            therapist: req.therapistId
        });

        if (!purchase) {
            return res.status(404).json({
                message: "Package purchase not found"
            });
        }

        // ======================================
        // HANDLE ALREADY VERIFIED PAYMENT
        // ======================================

        if (purchase.status === "paid") {
            if (
                purchase.paymentId === razorpay_payment_id &&
                purchase.paymentOrderId === razorpay_order_id
            ) {
                await notifyPaymentCaptured(purchase);
                const invoice = await createInvoiceForPurchase(
                    purchase
                );

                return res.status(200).json({
                    message: "Payment already verified and invoice available",
                    purchase,
                    invoice
                });
            }

            return res.status(409).json({
                message: "This purchase has already been paid"
            });
        }

        if (
            !["pending", "failed"].includes(purchase.status) ||
            purchase.paymentOrderId !== razorpay_order_id
        ) {
            return res.status(400).json({
                message: "Invalid or expired payment order"
            });
        }

        if (!process.env.RAZORPAY_KEY_SECRET) {
            return res.status(500).json({
                message: "Payment verification is not configured"
            });
        }

        // ======================================
        // STEP 1: VERIFY RAZORPAY SIGNATURE
        // ======================================

        const expectedSignature = crypto
            .createHmac(
                "sha256",
                process.env.RAZORPAY_KEY_SECRET
            )
            .update(
                `${razorpay_order_id}|${razorpay_payment_id}`
            )
            .digest("hex");

        const validSignatureFormat =
            /^[a-f0-9]{64}$/i.test(razorpay_signature);

        const signatureIsValid =
            validSignatureFormat &&
            expectedSignature.length === razorpay_signature.length &&
            crypto.timingSafeEqual(
                Buffer.from(expectedSignature, "hex"),
                Buffer.from(razorpay_signature, "hex")
            );

        if (!signatureIsValid) {
            return res.status(400).json({
                message: "Payment signature verification failed"
            });
        }

        // ======================================
        // STEP 2: FETCH ACTUAL PAYMENT DETAILS
        // ======================================

        const payment = await razorpay.payments.fetch(
            razorpay_payment_id
        );

        const expectedAmount = Math.round(
            Number(purchase.packageSnapshot.price) * 100
        );

        if (payment.order_id !== razorpay_order_id) {
            return res.status(400).json({
                message: "Payment does not belong to this order"
            });
        }

        if (payment.amount !== expectedAmount) {
            return res.status(400).json({
                message: "Payment amount does not match the package price"
            });
        }

        if (payment.currency !== "INR") {
            return res.status(400).json({
                message: "Invalid payment currency"
            });
        }

        if (payment.status !== "captured") {
            return res.status(400).json({
                message: "Payment has not been successfully captured"
            });
        }

        // ======================================
        // STEP 3: CALCULATE PACKAGE VALIDITY
        // ======================================

        const validityDays = Number(
            purchase.packageSnapshot.validityDays
        );

        const totalSessions = Number(
            purchase.packageSnapshot.sessions
        );

        if (
            !Number.isInteger(validityDays) ||
            validityDays <= 0 ||
            !Number.isInteger(totalSessions) ||
            totalSessions <= 0
        ) {
            return res.status(400).json({
                message: "Invalid package validity or session information"
            });
        }

        const startDate = new Date();

        const expiryDate = new Date(startDate);

        expiryDate.setDate(
            expiryDate.getDate() + validityDays
        );

        // ======================================
        // STEP 4: ACTIVATE PACKAGE ATOMICALLY
        // ======================================

        const updatedPurchase =
            await ClientPackagePurchase.findOneAndUpdate(
                {
                    _id: purchase._id,
                    status: { $in: ["pending", "failed"] },
                    paymentOrderId: razorpay_order_id
                },
                {
                    $set: {
                        status: "paid",
                        paymentId: razorpay_payment_id,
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

        // ======================================
        // STEP 5: HANDLE WEBHOOK RACE CONDITION
        // ======================================

        if (!updatedPurchase) {
            const latestPurchase =
                await ClientPackagePurchase.findById(
                    purchase._id
                );

            // The webhook may have activated this exact payment first
            if (
                latestPurchase &&
                latestPurchase.status === "paid" &&
                latestPurchase.paymentId === razorpay_payment_id &&
                latestPurchase.paymentOrderId === razorpay_order_id
            ) {
                await notifyPaymentCaptured(latestPurchase);
                const invoice = await createInvoiceForPurchase(
                    latestPurchase
                );

                return res.status(200).json({
                    message: "Payment already processed and invoice available",
                    purchase: latestPurchase,
                    invoice
                });
            }

            return res.status(409).json({
                message: "Payment is already being processed or purchase status changed"
            });
        }

        // ======================================
        // STEP 6: CREATE OR RECOVER INVOICE
        // ======================================

        await notifyPaymentCaptured(updatedPurchase);

        const invoice = await createInvoiceForPurchase(
            updatedPurchase
        );

        return res.status(200).json({
            message: "Payment verified, package activated and invoice generated successfully",
            purchase: updatedPurchase,
            invoice
        });

    } catch (error) {
        console.error("Verify Razorpay Payment Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        return res.status(500).json({
            message: "Payment verification or invoice generation needs attention"
        });
    }
};


// ==========================================
// EXPORT CONTROLLERS
// ==========================================

module.exports = {
    createRazorpayOrder,
    verifyRazorpayPayment
};
