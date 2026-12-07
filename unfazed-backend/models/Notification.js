const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
    {
        recipient: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        recipientRole: {
            type: String,
            enum: ["therapist", "client"],
            required: true
        },
        type: {
            type: String,
            enum: [
                "new_message",
                "appointment_booked",
                "appointment_cancelled",
                "appointment_rescheduled",
                "payment_captured",
                "session_reminder",
                "invitation_accepted"
            ],
            required: true
        },
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 120
        },
        message: {
            type: String,
            required: true,
            trim: true,
            maxlength: 500
        },
        relatedResourceType: {
            type: String,
            enum: ["message", "appointment", "purchase", "invitation", null],
            default: null
        },
        relatedResourceId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null
        },
        channel: {
            type: String,
            enum: ["in_app", "email", "whatsapp"],
            default: "in_app",
            index: true
        },
        deliveryStatus: {
            type: String,
            enum: [
                "pending",
                "processing",
                "retrying",
                "sent",
                "failed",
                "not_configured",
                "skipped"
            ],
            default: undefined
        },
        attemptCount: {
            type: Number,
            default: 0,
            min: 0
        },
        lastAttemptedAt: {
            type: Date,
            default: null
        },
        nextRetryAt: {
            type: Date,
            default: null
        },
        failureCategory: {
            type: String,
            enum: [
                "transient",
                "permanent",
                "configuration",
                "exhausted",
                "unknown_outcome",
                "recipient_unavailable",
                "preference_disabled",
                null
            ],
            default: null
        },
        claimToken: {
            type: String,
            default: ""
        },
        claimExpiresAt: {
            type: Date,
            default: null
        },
        reminderHours: {
            type: Number,
            enum: [1, 24, null],
            default: null
        },
        providerMessageId: {
            type: String,
            default: ""
        },
        deliveryError: {
            type: String,
            default: "",
            maxlength: 240
        },
        readAt: {
            type: Date,
            default: null
        },
        dedupeKey: {
            type: String,
            default: undefined,
            maxlength: 200
        }
    },
    { timestamps: true }
);

notificationSchema.index({
    recipient: 1,
    recipientRole: 1,
    createdAt: -1
});
notificationSchema.index({
    recipient: 1,
    recipientRole: 1,
    readAt: 1
});
notificationSchema.index({
    recipient: 1,
    channel: 1,
    createdAt: -1
});
notificationSchema.index({
    channel: 1,
    deliveryStatus: 1,
    nextRetryAt: 1
});
notificationSchema.index({
    channel: 1,
    deliveryStatus: 1,
    claimExpiresAt: 1
});
notificationSchema.index(
    { dedupeKey: 1 },
    { unique: true, sparse: true }
);

module.exports = mongoose.model("Notification", notificationSchema);
