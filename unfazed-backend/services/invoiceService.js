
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

    // Check whether an invoice already exists
    const existingInvoice = await Invoice.findOne({
        purchase: purchase._id
    });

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

    // Validate purchase information
    if (
        !purchase.packageSnapshot ||
        !purchase.paymentId ||
        !purchase.paymentOrderId
    ) {
        throw new Error(
            "Purchase payment or package information is incomplete"
        );
    }

    const packagePrice = Number(
        purchase.packageSnapshot.price
    );

    if (
        !Number.isFinite(packagePrice) ||
        packagePrice < 0
    ) {
        throw new Error("Invalid invoice amount");
    }

    const paymentDate =
        purchase.paymentVerifiedAt || new Date();

    // Generate invoice number
    const invoiceNumber =
        `UNF-${paymentDate.getFullYear()}-${purchase._id.toString().toUpperCase()}`;

    const subtotal = packagePrice;
    const taxAmount = 0;
    const totalAmount = subtotal + taxAmount;

    // Create invoice without duplicating an existing purchase invoice
    const invoice = await Invoice.findOneAndUpdate(
        {
            purchase: purchase._id
        },
        {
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
                totalAmount,

                paymentId: purchase.paymentId,
                paymentOrderId: purchase.paymentOrderId,

                paymentStatus: "paid",
                paymentDate
            }
        },
        {
            new: true,
            upsert: true,
            setDefaultsOnInsert: true
        }
    );

    return invoice;
};

// ==========================================
// EXPORT SERVICE
// ==========================================

module.exports = {
    createInvoiceForPurchase
};
