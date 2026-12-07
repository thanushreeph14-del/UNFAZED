const crypto = require("crypto");
const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Client = require("../models/Client");
const Notification = require("../models/Notification");
const Therapist = require("../models/Therapist");
const emailService = require("./emailService");
const whatsappService = require("./whatsappService");

const APPOINTMENT_EVENTS = new Set([
    "appointment_booked",
    "appointment_cancelled",
    "appointment_rescheduled",
    "session_reminder"
]);
const DELIVERY_CHANNELS = ["email", "whatsapp"];

function readPositiveInteger(name, defaultValue, min, max) {
    const raw = process.env[name];
    if (raw === undefined || raw === "") return defaultValue;
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < min || value > max) {
        throw new TypeError(`${name} must be an integer between ${min} and ${max}`);
    }
    return value;
}

function getDeliveryConfig() {
    const config = {
        maxAttempts: readPositiveInteger(
            "NOTIFICATION_RETRY_MAX_ATTEMPTS",
            5,
            1,
            20
        ),
        baseDelayMs: readPositiveInteger(
            "NOTIFICATION_RETRY_BASE_DELAY_MS",
            60000,
            1000,
            86400000
        ),
        maxDelayMs: readPositiveInteger(
            "NOTIFICATION_RETRY_MAX_DELAY_MS",
            3600000,
            1000,
            86400000
        ),
        claimLeaseMs: readPositiveInteger(
            "NOTIFICATION_DELIVERY_CLAIM_LEASE_MS",
            60000,
            30000,
            600000
        ),
        batchSize: readPositiveInteger(
            "NOTIFICATION_RETRY_BATCH_SIZE",
            100,
            1,
            1000
        )
    };
    if (config.maxDelayMs < config.baseDelayMs) {
        throw new TypeError(
            "NOTIFICATION_RETRY_MAX_DELAY_MS must be at least NOTIFICATION_RETRY_BASE_DELAY_MS"
        );
    }
    return config;
}

function getDeliveryKey(appointmentId, eventType, reminderHours, channel, version) {
    const eventKey = eventType === "session_reminder"
        ? `reminder_${reminderHours}h_${version}`
        : `${eventType}_${version}`;
    return `appointment:${appointmentId}:${eventKey}:${channel}`;
}

async function saveDeliveryRecord({
    therapistId,
    appointmentId,
    eventType,
    reminderHours,
    channel,
    version,
    status = "pending",
    providerMessageId = "",
    error = ""
}) {
    const copy = {
        appointment_booked: ["Appointment confirmation", "Appointment confirmation delivery"],
        appointment_cancelled: ["Appointment cancellation", "Appointment cancellation delivery"],
        appointment_rescheduled: ["Appointment rescheduled", "Appointment rescheduled delivery"],
        session_reminder: ["Upcoming appointment reminder", `${reminderHours}-hour appointment reminder`]
    }[eventType];
    const dedupeKey = getDeliveryKey(
        appointmentId,
        eventType,
        reminderHours,
        channel,
        version
    );

    try {
        const notification = await Notification.create({
            recipient: therapistId,
            recipientRole: "therapist",
            type: eventType,
            title: copy[0],
            message: copy[1],
            relatedResourceType: "appointment",
            relatedResourceId: appointmentId,
            channel,
            deliveryStatus: status,
            deliveryError: error,
            providerMessageId,
            reminderHours: eventType === "session_reminder"
                ? reminderHours
                : null,
            dedupeKey
        });
        return { notification, created: true };
    } catch (createError) {
        if (createError.code === 11000) {
            const notification = await Notification.findOne({ dedupeKey });
            if (notification) return { notification, created: false };
        }
        throw createError;
    }
}

function buildClaimFilter(notificationId, now) {
    return {
        _id: notificationId,
        channel: { $in: DELIVERY_CHANNELS },
        type: { $in: Array.from(APPOINTMENT_EVENTS) },
        relatedResourceType: "appointment",
        $or: [
            {
                deliveryStatus: { $in: ["pending", "retrying"] },
                $or: [
                    { nextRetryAt: null },
                    { nextRetryAt: { $lte: now } }
                ]
            }
        ]
    };
}

async function claimDelivery(notificationId, now = new Date()) {
    const config = getDeliveryConfig();
    const filter = buildClaimFilter(notificationId, now);
    filter.$and = [{
        $or: [
            { attemptCount: { $lt: config.maxAttempts } },
            { attemptCount: { $exists: false } }
        ]
    }];
    return Notification.findOneAndUpdate(
        filter,
        {
            $set: {
                deliveryStatus: "processing",
                lastAttemptedAt: now,
                claimToken: crypto.randomUUID(),
                claimExpiresAt: new Date(now.getTime() + config.claimLeaseMs)
            },
            $inc: { attemptCount: 1 }
        },
        { returnDocument: "after" }
    );
}

async function finalizeExhaustedDelivery(notificationId, now) {
    const config = getDeliveryConfig();
    const filter = buildClaimFilter(notificationId, now);
    filter.attemptCount = { $gte: config.maxAttempts };
    return Notification.findOneAndUpdate(
        filter,
        {
            $set: {
                deliveryStatus: "failed",
                failureCategory: "exhausted",
                deliveryError: "Notification retry limit reached during worker recovery.",
                nextRetryAt: null
            },
            $unset: {
                claimToken: "",
                claimExpiresAt: ""
            }
        },
        { returnDocument: "after" }
    );
}

async function recoverStaleProcessingDelivery(notificationId, now = new Date()) {
    return Notification.findOneAndUpdate(
        {
            _id: notificationId,
            channel: { $in: DELIVERY_CHANNELS },
            type: { $in: Array.from(APPOINTMENT_EVENTS) },
            relatedResourceType: "appointment",
            deliveryStatus: "processing",
            claimExpiresAt: { $lte: now }
        },
        {
            $set: {
                deliveryStatus: "failed",
                failureCategory: "unknown_outcome",
                deliveryError:
                    "Worker stopped during delivery; provider outcome is unknown. Manual review is required.",
                nextRetryAt: null
            },
            $unset: {
                claimToken: "",
                claimExpiresAt: ""
            }
        },
        { returnDocument: "after" }
    );
}

function getRetryDelay(attemptCount, config = getDeliveryConfig()) {
    return Math.min(
        config.baseDelayMs * (2 ** Math.max(0, attemptCount - 1)),
        config.maxDelayMs
    );
}

async function finishDelivery(notification, result, now = new Date()) {
    const config = getDeliveryConfig();
    const isSent = result.status === "sent";
    const notConfigured = result.status === "not_configured";
    const failureCategory = notConfigured
        ? "configuration"
        : result.failureCategory || "permanent";
    const canRetry = !isSent &&
        !notConfigured &&
        failureCategory === "transient" &&
        notification.attemptCount < config.maxAttempts;
    const deliveryStatus = isSent
        ? "sent"
        : notConfigured
            ? "not_configured"
            : canRetry
                ? "retrying"
                : "failed";
    const update = {
        $set: {
            deliveryStatus,
            providerMessageId: isSent
                ? String(result.providerMessageId || "")
                : "",
            deliveryError: isSent
                ? ""
                : String(result.error || "Notification delivery failed").slice(0, 240),
            failureCategory: isSent
                ? null
                : canRetry
                    ? "transient"
                    : failureCategory === "transient"
                        ? "exhausted"
                        : failureCategory,
            nextRetryAt: canRetry
                ? new Date(now.getTime() + getRetryDelay(notification.attemptCount, config))
                : null
        },
        $unset: {
            claimToken: "",
            claimExpiresAt: ""
        }
    };
    const updated = await Notification.findOneAndUpdate(
        {
            _id: notification._id,
            deliveryStatus: "processing",
            claimToken: notification.claimToken
        },
        update,
        { returnDocument: "after" }
    );
    if (!updated) {
        console.warn("Notification delivery result was not saved because its claim expired");
    }
    return updated;
}

async function markSkipped(notification, category, reason) {
    const updated = await Notification.findOneAndUpdate(
        {
            _id: notification._id,
            deliveryStatus: "processing",
            claimToken: notification.claimToken
        },
        {
            $set: {
                deliveryStatus: "skipped",
                failureCategory: category,
                deliveryError: reason,
                nextRetryAt: null
            },
            $unset: {
                claimToken: "",
                claimExpiresAt: ""
            }
        },
        { returnDocument: "after" }
    );
    if (!updated) {
        console.warn("Notification skip state was not saved because its claim expired");
    }
    return updated;
}

async function sendClaimedDelivery(notification, details, now = new Date()) {
    const recipient = notification.channel === "email"
        ? details.email
        : details.phone;
    let result;
    if (!recipient) {
        result = {
            status: "failed",
            failureCategory: "permanent",
            error: notification.channel === "email"
                ? "Recipient email address is missing."
                : "Recipient phone number is missing."
        };
    } else {
        try {
            result = notification.channel === "email"
                ? await emailService.sendAppointmentEmail(details)
                : await whatsappService.sendAppointmentTemplate(details);
        } catch (error) {
            console.error("Appointment provider call failed:", {
                channel: notification.channel,
                name: error.name
            });
            result = {
                status: "failed",
                failureCategory: "transient",
                error: "Notification provider request failed."
            };
        }
    }

    const updated = await finishDelivery(notification, result, now);
    if (updated) {
        console.info("Appointment notification delivery:", {
            channel: notification.channel,
            status: updated.deliveryStatus,
            attemptCount: updated.attemptCount,
            providerMessageId: updated.providerMessageId || ""
        });
    }
    return updated || notification;
}

function makeDeliveryDetails(appointment, therapist, client) {
    return {
        email: client.email,
        phone: client.phone,
        clientName: client.name,
        therapistName: therapist.name,
        appointment,
        timeZone: appointment.timeZone ||
            therapist.notificationPreferences?.timeZone || "UTC",
        eventType: appointment.eventType,
        reminderHours: appointment.reminderHours
    };
}

async function deliverChannel({
    appointment,
    therapist,
    client,
    eventType,
    reminderHours,
    channel,
    version,
    now
}) {
    const reservation = await saveDeliveryRecord({
        therapistId: therapist._id,
        appointmentId: appointment._id,
        eventType,
        reminderHours,
        channel,
        version
    });
    const claim = await claimDelivery(
        reservation.notification._id,
        now || new Date()
    );
    if (!claim) return reservation.notification;

    return sendClaimedDelivery(claim, {
        ...makeDeliveryDetails(appointment, therapist, client),
        eventType,
        reminderHours
    }, now || new Date());
}

function getAppointmentTime(appointment) {
    return new Date(appointment.appointmentDate).getTime();
}

async function retryNotificationDelivery(notificationId, options = {}) {
    const now = options.now || new Date();
    const notification = await claimDelivery(notificationId, now);
    if (!notification) {
        return finalizeExhaustedDelivery(notificationId, now);
    }

    const appointment = await Appointment.findById(
        notification.relatedResourceId
    ).lean();
    if (!appointment) {
        return markSkipped(
            notification,
            "recipient_unavailable",
            "Appointment is no longer available."
        );
    }

    const therapistId = appointment.therapist?._id || appointment.therapist;
    const clientId = appointment.client?._id || appointment.client;
    const [therapist, client] = await Promise.all([
        Therapist.findById(therapistId)
            .select("name notificationPreferences"),
        Client.findOne({
            _id: clientId,
            therapist: therapistId,
            status: "active"
        })
            .select("name email phone therapist")
    ]);

    if (!therapist || !client) {
        return markSkipped(
            notification,
            "recipient_unavailable",
            "Active appointment recipient is unavailable."
        );
    }

    const preferences = therapist.notificationPreferences || {};
    const channelEnabled = notification.channel === "email"
        ? preferences.emailEnabled === true
        : preferences.whatsappEnabled === true;
    const reminderEnabled = notification.type !== "session_reminder" ||
        preferences.reminderHours?.includes(notification.reminderHours);
    if (!channelEnabled || !reminderEnabled) {
        return markSkipped(
            notification,
            "preference_disabled",
            "Notification preference is disabled."
        );
    }

    if (
        notification.type === "session_reminder" &&
        (
            appointment.status !== "scheduled" ||
            getAppointmentTime(appointment) <= now.getTime()
        )
    ) {
        return markSkipped(
            notification,
            "recipient_unavailable",
            "Appointment is no longer eligible for a reminder."
        );
    }

    const appointmentStatusMatches = notification.type === "appointment_cancelled"
        ? appointment.status === "cancelled"
        : appointment.status === "scheduled";
    if (!appointmentStatusMatches) {
        return markSkipped(
            notification,
            "recipient_unavailable",
            "Appointment is no longer scheduled."
        );
    }

    const details = makeDeliveryDetails(appointment, therapist, client);
    details.eventType = notification.type;
    details.reminderHours = notification.reminderHours;
    return sendClaimedDelivery(notification, details, now);
}

async function processDueNotificationRetries(options = {}) {
    const now = options.now || new Date();
    const config = getDeliveryConfig();
    const eligibleFilter = {
        channel: { $in: DELIVERY_CHANNELS },
        type: { $in: Array.from(APPOINTMENT_EVENTS) },
        relatedResourceType: "appointment",
        $or: [
            {
                deliveryStatus: { $in: ["pending", "retrying"] },
                $or: [
                    { nextRetryAt: null },
                    { nextRetryAt: { $lte: now } }
                ]
            },
            {
                deliveryStatus: "processing",
                claimExpiresAt: { $lte: now }
            }
        ]
    };
    let processed = 0;
    while (true) {
        const candidates = await Notification.find(eligibleFilter)
            .select("_id deliveryStatus")
            .sort({ nextRetryAt: 1, createdAt: 1 })
            .limit(config.batchSize)
            .lean();
        if (candidates.length === 0) break;

        for (const candidate of candidates) {
            const result = candidate.deliveryStatus === "processing"
                ? await recoverStaleProcessingDelivery(candidate._id, now)
                : await retryNotificationDelivery(candidate._id, { now });
            if (result) processed += 1;
        }
    }
    return processed;
}

async function deliverAppointmentNotification({
    appointment,
    eventType,
    reminderHours,
    now
}) {
    if (!APPOINTMENT_EVENTS.has(eventType)) return [];
    const therapistId = appointment.therapist?._id || appointment.therapist;
    const clientId = appointment.client?._id || appointment.client;
    if (
        !mongoose.Types.ObjectId.isValid(therapistId) ||
        !mongoose.Types.ObjectId.isValid(clientId)
    ) {
        return [];
    }

    let therapist;
    let client;
    try {
        [therapist, client] = await Promise.all([
            Therapist.findById(therapistId).select("name notificationPreferences"),
            Client.findOne({
                _id: clientId,
                therapist: therapistId,
                status: "active"
            })
                .select("name email phone therapist")
        ]);
    } catch (error) {
        console.error("Appointment recipient lookup failed:", error.name);
        return [];
    }
    if (!therapist || !client) return [];

    const preferences = therapist.notificationPreferences || {};
    const enabledChannels = [];
    if (preferences.emailEnabled === true) enabledChannels.push("email");
    if (preferences.whatsappEnabled === true) enabledChannels.push("whatsapp");
    if (
        eventType === "session_reminder" &&
        !preferences.reminderHours?.includes(reminderHours)
    ) {
        return [];
    }
    if (enabledChannels.length === 0) return [];

    const version = eventType === "session_reminder"
        ? `${getAppointmentTime(appointment)}:${reminderHours}`
        : String(appointment.updatedAt?.getTime?.() || appointment._id);

    return Promise.all(enabledChannels.map((channel) =>
        deliverChannel({
            appointment,
            therapist,
            client,
            eventType,
            reminderHours,
            channel,
            version,
            now
        }).catch((error) => {
            console.error("Appointment notification delivery failed:", {
                channel,
                name: error.name
            });
            return null;
        })
    ));
}

module.exports = {
    deliverAppointmentNotification,
    saveDeliveryRecord,
    getDeliveryKey,
    getDeliveryConfig,
    getRetryDelay,
    claimDelivery,
    finalizeExhaustedDelivery,
    recoverStaleProcessingDelivery,
    retryNotificationDelivery,
    processDueNotificationRetries
};
