
const mongoose = require("mongoose");

const invoiceSchema = new mongoose.Schema(
    {
        invoiceNumber: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },

        purchase: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "ClientPackagePurchase",
            required: true,
            unique: true
        },

        therapist: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Therapist",
            required: true,
            index: true
        },

        client: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Client",
            required: true
        },

        // Preserve details as they were when the invoice was generated
        therapistSnapshot: {
            name: {
                type: String,
                required: true
            },
            email: {
                type: String,
                required: true
            }
        },

        clientSnapshot: {
            name: {
                type: String,
                required: true
            },
            email: {
                type: String,
                required: true
            },
            phone: {
                type: String,
                default: ""
            }
        },

        packageSnapshot: {
            name: {
                type: String,
                required: true
            },
            sessions: {
                type: Number,
                required: true
            },
            price: {
                type: Number,
                required: true,
                min: 0
            }
        },

        currency: {
            type: String,
            default: "INR"
        },

        subtotal: {
            type: Number,
            required: true,
            min: 0
        },

        taxAmount: {
            type: Number,
            default: 0,
            min: 0
        },

        totalAmount: {
            type: Number,
            required: true,
            min: 0
        },

        paymentId: {
            type: String,
            required: true
        },

        paymentOrderId: {
            type: String,
            required: true
        },

        paymentStatus: {
            type: String,
            enum: ["paid", "partially_refunded", "refunded"],
            default: "paid"
        },

        refundStatus: {
            type: String,
            enum: [
                "none",
                "pending",
                "partially_refunded",
                "refunded",
                "failed"
            ],
            default: "none"
        },

        refundedAmount: {
            type: Number,
            default: 0,
            min: 0
        },

        netPaidAmount: {
            type: Number,
            default: 0,
            min: 0
        },

        lastRefundAt: {
            type: Date,
            default: null
        },

        paymentDate: {
            type: Date,
            required: true
        }
    },
    {
        timestamps: true
    }
);

invoiceSchema.index({ therapist: 1, createdAt: -1 });

const Invoice = mongoose.model("Invoice", invoiceSchema);

module.exports = Invoice;
