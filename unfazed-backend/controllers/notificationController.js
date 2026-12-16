const mongoose = require("mongoose");
const Notification = require("../models/Notification");
const Therapist = require("../models/Therapist");
const emailService = require("../services/emailService");
const whatsappService = require("../services/whatsappService");
const { emitToUser } = require("../services/realtimeService");

function getIdentity(req, role) {
    return role === "client"
        ? { recipient: req.clientAccountId, recipientRole: "client" }
        : { recipient: req.therapistId, recipientRole: "therapist" };
}

function parsePagination(query) {
    const page = query.page === undefined ? 1 : Number(query.page);
    const limit = query.limit === undefined ? 20 : Number(query.limit);
    if (
        !Number.isInteger(page) ||
        page < 1 ||
        page > 10000 ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        return null;
    }
    return { page, limit, skip: (page - 1) * limit };
}

function reportError(res, error) {
    console.error("Notification request failed:", error.name);
    return res.status(500).json({
        message: "Unable to process notification request"
    });
}

function inAppChannelFilter() {
    return {
        $or: [
            { channel: "in_app" },
            { channel: { $exists: false } }
        ]
    };
}

function listNotifications(role) {
    return async (req, res) => {
        const pagination = parsePagination(req.query);
        if (!pagination) {
            return res.status(400).json({
                message: "Page must be positive and limit must be between 1 and 100."
            });
        }
        try {
            const identity = getIdentity(req, role);
            const filter = {
                recipient: identity.recipient,
                recipientRole: identity.recipientRole,
                ...inAppChannelFilter()
            };
            const [notifications, total, unreadCount] = await Promise.all([
                Notification.find(filter)
                    .sort({ createdAt: -1, _id: -1 })
                    .skip(pagination.skip)
                    .limit(pagination.limit)
                    .lean(),
                Notification.countDocuments(filter),
                Notification.countDocuments({ ...filter, readAt: null })
            ]);
            return res.status(200).json({
                notifications,
                unreadCount,
                pagination: {
                    page: pagination.page,
                    limit: pagination.limit,
                    total,
                    hasMore: pagination.skip + notifications.length < total
                }
            });
        } catch (error) {
            return reportError(res, error);
        }
    };
}

function getUnreadCount(role) {
    return async (req, res) => {
        try {
            const identity = getIdentity(req, role);
            const unreadCount = await Notification.countDocuments({
                ...identity,
                ...inAppChannelFilter(),
                readAt: null
            });
            return res.status(200).json({ unreadCount });
        } catch (error) {
            return reportError(res, error);
        }
    };
}

function markNotificationRead(role) {
    return async (req, res) => {
        if (!mongoose.Types.ObjectId.isValid(req.params.notificationId)) {
            return res.status(400).json({ message: "Invalid notification ID" });
        }
        try {
            const identity = getIdentity(req, role);
            const notification = await Notification.findOne({
                _id: req.params.notificationId,
                ...identity,
                ...inAppChannelFilter()
            });
            if (!notification) {
                return res.status(404).json({ message: "Notification not found" });
            }
            if (!notification.readAt) {
                notification.readAt = new Date();
                await notification.save();
                emitToUser(
                    role,
                    identity.recipient.toString(),
                    "notification:updated",
                    { id: notification._id, readAt: notification.readAt }
                );
            }
            return res.status(200).json({ notification });
        } catch (error) {
            return reportError(res, error);
        }
    };
}

function markAllNotificationsRead(role) {
    return async (req, res) => {
        try {
            const identity = getIdentity(req, role);
            const result = await Notification.updateMany(
                { ...identity, ...inAppChannelFilter(), readAt: null },
                { $set: { readAt: new Date() } }
            );
            emitToUser(
                role,
                identity.recipient.toString(),
                "notifications:read-all",
                { updated: result.modifiedCount }
            );
            return res.status(200).json({ updated: result.modifiedCount });
        } catch (error) {
            return reportError(res, error);
        }
    };
}

function deleteNotification(role) {
    return async (req, res) => {
        if (!mongoose.Types.ObjectId.isValid(req.params.notificationId)) {
            return res.status(400).json({ message: "Invalid notification ID" });
        }
        try {
            const identity = getIdentity(req, role);
            const notification = await Notification.findOneAndDelete({
                _id: req.params.notificationId,
                ...identity,
                ...inAppChannelFilter()
            });
            if (!notification) {
                return res.status(404).json({ message: "Notification not found" });
            }
            const wasUnread = !notification.readAt;
            emitToUser(
                role,
                identity.recipient.toString(),
                "notification:deleted",
                { id: notification._id, wasUnread }
            );
            return res.status(200).json({ message: "Notification deleted" });
        } catch (error) {
            return reportError(res, error);
        }
    };
}

function getDefaultPreferences() {
    return {
        emailEnabled: false,
        whatsappEnabled: false,
        reminderHours: [24, 1],
        timeZone: "UTC"
    };
}

function isValidTimeZone(value) {
    if (typeof value !== "string" || value.length > 100) return false;
    try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
    } catch {
        return false;
    }
}

async function getNotificationSettings(req, res) {
    try {
        const therapist = await Therapist.findById(req.therapistId)
            .select("notificationPreferences");
        if (!therapist) {
            return res.status(404).json({ message: "Therapist not found" });
        }
        const settings = {
            ...getDefaultPreferences(),
            ...(therapist.notificationPreferences?.toObject?.() ||
                therapist.notificationPreferences || {})
        };
        const whatsappConfigured = [
            ["appointment_booked", undefined],
            ["appointment_cancelled", undefined],
            ["appointment_rescheduled", undefined],
            ["session_reminder", 24],
            ["session_reminder", 1]
        ].every(([eventType, hours]) =>
            whatsappService.isConfigured(eventType, hours)
        );
        return res.status(200).json({
            settings,
            integrations: {
                emailConfigured: emailService.isConfigured(),
                whatsappConfigured
            }
        });
    } catch (error) {
        return reportError(res, error);
    }
}

async function updateNotificationSettings(req, res) {
    const body = req.body || {};
    const allowedKeys = new Set([
        "emailEnabled",
        "whatsappEnabled",
        "reminderHours",
        "timeZone"
    ]);
    if (Object.keys(body).some((key) => !allowedKeys.has(key))) {
        return res.status(400).json({
            message: "Unsupported notification setting."
        });
    }
    if (
        (body.emailEnabled !== undefined &&
            typeof body.emailEnabled !== "boolean") ||
        (body.whatsappEnabled !== undefined &&
            typeof body.whatsappEnabled !== "boolean") ||
        (body.reminderHours !== undefined &&
            (!Array.isArray(body.reminderHours) ||
                body.reminderHours.some((hour) => ![1, 24].includes(hour)) ||
                new Set(body.reminderHours).size !== body.reminderHours.length)) ||
        (body.timeZone !== undefined && !isValidTimeZone(body.timeZone))
    ) {
        return res.status(400).json({ message: "Invalid notification settings." });
    }

    const updates = {};
    for (const key of allowedKeys) {
        if (body[key] !== undefined) {
            updates[`notificationPreferences.${key}`] = body[key];
        }
    }
    if (Object.keys(updates).length === 0) {
        return res.status(400).json({
            message: "No notification settings provided."
        });
    }

    try {
        const therapist = await Therapist.findByIdAndUpdate(
            req.therapistId,
            { $set: updates },
            { returnDocument: "after", runValidators: true }
        );
        if (!therapist) {
            return res.status(404).json({ message: "Therapist not found" });
        }
        return getNotificationSettings(req, res);
    } catch (error) {
        return reportError(res, error);
    }
}

async function getDeliveryHistory(req, res) {
    const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        return res.status(400).json({
            message: "Limit must be between 1 and 100."
        });
    }
    try {
        const deliveries = await Notification.find({
            recipient: req.therapistId,
            recipientRole: "therapist",
            channel: { $in: ["email", "whatsapp"] }
        })
            .select("type title channel deliveryStatus providerMessageId deliveryError attemptCount lastAttemptedAt nextRetryAt failureCategory relatedResourceId createdAt")
            .sort({ createdAt: -1 })
            .limit(limit)
            .lean();
        return res.status(200).json({ deliveries });
    } catch (error) {
        return reportError(res, error);
    }
}

module.exports = {
    listNotifications,
    getUnreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    getNotificationSettings,
    updateNotificationSettings,
    getDeliveryHistory
};
