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
            enum: ["active", "trial", "expired", "cancelled"],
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
        }
    },
    { timestamps: true }
);

module.exports = mongoose.model("Subscription", subscriptionSchema);
