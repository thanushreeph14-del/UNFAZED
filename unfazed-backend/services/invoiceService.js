
const Therapist = require("../models/Therapist");
const Client = require("../models/Client");
const Invoice = require("../models/Invoice");

// ==========================================
// CREATE OR RECOVER INVOICE FOR A PURCHASE
// ==========================================

const createInvoiceForPurchase = async (purchase) => {
    if (!purchase || !purchase._id) {
        throw new Error("Valid purchase information is required");
    }

    if (
        !purchase.packageSnapshot ||
        !purchase.paymentId ||
        !purchase.paymentOrderId
    ) {
        throw new Error(
            "Purchase payment or package information is incomplete"
        );
    }

    const packagePrice = Number(purchase.packageSnapshot.price);
    const amountRefundedPaise = Number(purchase.amountRefunded || 0);
    if (
        !Number.isFinite(packagePrice) ||
        packagePrice < 0 ||
        !Number.isSafeInteger(amountRefundedPaise) ||
        amountRefundedPaise < 0 ||
        amountRefundedPaise > Math.round(packagePrice * 100)
    ) {
        throw new Error("Invalid invoice or refund amount");
    }

    const refundedAmount = Number(purchase.amountRefunded || 0) / 100;
    const refundStatus = purchase.refundStatus || "none";
    const paymentStatus = purchase.status === "refunded" ||
        refundStatus === "refunded"
        ? "refunded"
        : refundedAmount > 0
            ? "partially_refunded"
            : "paid";
    const refundFields = {
        paymentStatus,
        refundStatus,
        refundedAmount,
        netPaidAmount: packagePrice - refundedAmount,
        lastRefundAt: purchase.lastRefundAt || null
    };

    const existingInvoice = await Invoice.findOneAndUpdate(
        { purchase: purchase._id },
        { $set: refundFields },
        { returnDocument: "after" }
    );

    if (existingInvoice) {
        return existingInvoice;
    }

    // Find therapist details
    const therapist = await Therapist.findById(
        purchase.therapist
    );

    // Find client details
    const client = await Client.findById(
        purchase.client
    );

    if (!therapist || !client) {
        throw new Error(
            "Therapist or client details are unavailable"
        );
    }

    const paymentDate =
        purchase.paymentVerifiedAt || new Date();

    // Generate invoice number
    const invoiceNumber =
        `UNF-${paymentDate.getFullYear()}-${purchase._id.toString().toUpperCase()}`;

    const subtotal = packagePrice;
    const taxAmount = 0;
    const invoiceTotalAmount = subtotal + taxAmount;

    // Create invoice without duplicating an existing purchase invoice
    let invoice;
    try {
        invoice = await Invoice.findOneAndUpdate(
            { purchase: purchase._id },
            {
                $set: refundFields,
                $setOnInsert: {
                    invoiceNumber,

                    purchase: purchase._id,
                    therapist: purchase.therapist,
                    client: purchase.client,

                    therapistSnapshot: {
                        name: therapist.name,
                        email: therapist.email
                    },

                    clientSnapshot: {
                        name: client.name,
                        email: client.email,
                        phone: client.phone || ""
                    },

                    packageSnapshot: {
                        name: purchase.packageSnapshot.name,
                        sessions: purchase.packageSnapshot.sessions,
                        price: packagePrice
                    },

                    currency: "INR",

                    subtotal,
                    taxAmount,
                    totalAmount: invoiceTotalAmount,

                    paymentId: purchase.paymentId,
                    paymentOrderId: purchase.paymentOrderId,

                    paymentDate
                }
            },
            {
                returnDocument: "after",
                upsert: true,
                setDefaultsOnInsert: true
            }
        );
    } catch (error) {
        if (error.code !== 11000) throw error;
        invoice = await Invoice.findOneAndUpdate(
            { purchase: purchase._id },
            { $set: refundFields },
            { returnDocument: "after" }
        );
        if (!invoice) throw error;
    }

    return invoice;
};

// ==========================================
// EXPORT SERVICE
// ==========================================

module.exports = {
    createInvoiceForPurchase
};
