
const mongoose = require("mongoose");

const refundSchema = new mongoose.Schema(
    {
        refundId: {
            type: String,
            required: true,
            trim: true,
            maxlength: 120
        },
        amount: {
            type: Number,
            required: true,
            min: 1
        },
        currency: {
            type: String,
            required: true,
            enum: ["INR"]
        },
        status: {
            type: String,
            required: true,
            enum: ["created", "pending", "processed", "failed"]
        },
        createdAt: {
            type: Date,
            default: null
        },
        processedAt: {
            type: Date,
            default: null
        },
        failedAt: {
            type: Date,
            default: null
        },
        lastEventAt: {
            type: Date,
            default: null
        },
        speedRequested: {
            type: String,
            default: ""
        },
        speedProcessed: {
            type: String,
            default: ""
        }
    },
    { _id: false }
);

const clientPackagePurchaseSchema = new mongoose.Schema(
    {
        client: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Client",
            required: true,
            index: true
        },

        clientAccount: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "ClientAccount",
            required: true
        },

        therapist: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Therapist",
            required: true,
            index: true
        },

        package: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Package",
            required: true
        },

        // Preserve package details at purchase time
        packageSnapshot: {
            name: {
                type: String,
                required: true
            },

            description: {
                type: String,
                default: ""
            },

            price: {
                type: Number,
                required: true,
                min: 0
            },

            sessions: {
                type: Number,
                required: true,
                min: 1
            },

            validityDays: {
                type: Number,
                required: true,
                min: 1
            }
        },

        totalSessions: {
            type: Number,
            required: true,
            min: 1
        },

        remainingSessions: {
            type: Number,
            required: true,
            min: 0
        },

        status: {
            type: String,
            enum: [
                "pending",
                "paid",
                "failed",
                "expired",
                "refunded"
            ],
            default: "pending",
            index: true
        },

        paymentProvider: {
            type: String,
            enum: ["razorpay"],
            default: "razorpay"
        },

        currency: {
            type: String,
            default: "INR"
        },

        paymentOrderId: {
            type: String,
            default: ""
        },

        paymentId: {
            type: String,
            default: ""
        },

        paymentVerifiedAt: {
            type: Date,
            default: null
        },

        paymentFailure: {
            paymentId: {
                type: String,
                default: ""
            },
            code: {
                type: String,
                default: ""
            },
            description: {
                type: String,
                default: ""
            },
            occurredAt: {
                type: Date,
                default: null
            }
        },

        amountRefunded: {
            type: Number,
            default: 0,
            min: 0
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

        refunds: {
            type: [refundSchema],
            default: []
        },

        refundWebhookEventIds: {
            type: [String],
            default: []
        },

        lastRefundAt: {
            type: Date,
            default: null
        },

        startDate: {
            type: Date,
            default: null
        },

        expiryDate: {
            type: Date,
            default: null
        }
    },
    {
        timestamps: true
    }
);

clientPackagePurchaseSchema.index({
    client: 1,
    therapist: 1,
    status: 1
});
clientPackagePurchaseSchema.index({ therapist: 1, createdAt: 1 });
clientPackagePurchaseSchema.index({
    therapist: 1,
    status: 1,
    paymentVerifiedAt: 1
});

const ClientPackagePurchase = mongoose.model(
    "ClientPackagePurchase",
    clientPackagePurchaseSchema
);

module.exports = ClientPackagePurchase;
