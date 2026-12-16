
const mongoose = require("mongoose");
const { TIERS } = require("../config/subscriptionTiers");

const subscriptionSchema = new mongoose.Schema(
    {
        therapist: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Therapist",
            required: true,
            unique: true
        },

        tier: {
            type: String,
            enum: Object.keys(TIERS),
            required: true,
            default: "free"
        },

        status: {
            type: String,
            enum: [
                "pending",
                "active",
                "trial",
                "expired",
                "halted",
                "paused",
                "cancelled",
                "completed"
            ],
            required: true,
            default: "active"
        },

        startDate: {
            type: Date,
            required: true,
            default: Date.now
        },

        endDate: {
            type: Date,
            default: null
        },

        trialEndDate: {
            type: Date,
            default: null
        },

        billingCycle: {
            type: String,
            enum: ["none", "monthly", "annual"],
            default: "none"
        },

        renewalDate: {
            type: Date,
            default: null
        },

        activeClientCount: {
            type: Number,
            min: 0,
            default: null
        },

        // Razorpay recurring subscription details
        paymentProvider: {
            type: String,
            enum: ["none", "razorpay"],
            default: "none"
        },

        razorpaySubscriptionId: {
            type: String,
            unique: true,
            sparse: true
        },

        razorpayPlanId: {
            type: String,
            default: null
        },

        razorpayCustomerId: {
            type: String,
            default: null
        },

        razorpayStatus: {
            type: String,
            default: null
        },

        razorpayPaymentId: {
            type: String,
            default: null
        },

        requestedTier: {
            type: String,
            enum: Object.keys(TIERS),
            default: null
        },

        subscriptionCreationRequestedAt: {
            type: Date,
            default: null
        },

        reconciliationLockToken: {
            type: String,
            default: null,
            select: false
        },

        reconciliationLockExpiresAt: {
            type: Date,
            default: null,
            select: false
        },

        subscriptionWebhookEventIds: {
            type: [String],
            default: []
        },

        billingHistory: {
            type: [{
                paymentId: { type: String, default: "" },
                eventName: { type: String, default: "" },
                status: {
                    type: String,
                    enum: ["authorized", "captured", "failed"],
                    required: true
                },
                amount: { type: Number, min: 0, default: null },
                currency: { type: String, default: "INR" },
                occurredAt: { type: Date, default: Date.now },
                periodStart: { type: Date, default: null },
                periodEnd: { type: Date, default: null }
            }],
            default: []
        },

        currentPeriodStart: {
            type: Date,
            default: null
        },

        currentPeriodEnd: {
            type: Date,
            default: null
        },

        cancelAtCycleEnd: {
            type: Boolean,
            default: false
        },

        cancelledAt: {
            type: Date,
            default: null
        },

        lastPaymentAt: {
            type: Date,
            default: null
        }
    },
    { timestamps: true }
);

module.exports = mongoose.model("Subscription", subscriptionSchema);
