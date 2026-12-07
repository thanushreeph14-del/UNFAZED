const mongoose = require("mongoose");
const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");
const Notification = require("../models/Notification");
const {
    deliverAppointmentNotification
} = require("./appointmentDeliveryService");
const { emitToUser } = require("./realtimeService");

const NOTIFICATION_TYPES = new Set([
    "new_message",
    "appointment_booked",
    "appointment_cancelled",
    "appointment_rescheduled",
    "payment_captured",
    "session_reminder",
    "invitation_accepted"
]);

async function createNotification(input) {
    if (
        !input ||
        !mongoose.Types.ObjectId.isValid(input.recipient) ||
        !["therapist", "client"].includes(input.recipientRole) ||
        !NOTIFICATION_TYPES.has(input.type) ||
        typeof input.title !== "string" ||
        typeof input.message !== "string"
    ) {
        const error = new TypeError("Invalid notification details");
        error.statusCode = 400;
        throw error;
    }

    if (input.dedupeKey) {
        const existing = await Notification.findOne({
            dedupeKey: input.dedupeKey
        });
        if (existing) return { notification: existing, created: false };
    }

    try {
        const notification = await Notification.create(input);
        emitToUser(
            notification.recipientRole,
            notification.recipient.toString(),
            "notification:new",
            notification.toObject()
        );
        return { notification, created: true };
    } catch (error) {
        if (error.code === 11000 && input.dedupeKey) {
            const existing = await Notification.findOne({
                dedupeKey: input.dedupeKey
            });
            if (existing) return { notification: existing, created: false };
        }
        throw error;
    }
}

async function createSafely(input) {
    try {
        return await createNotification(input);
    } catch (error) {
        console.error(
            "Notification creation failed:",
            input.type,
            error.name
        );
        return null;
    }
}

async function findClientAccount(clientId, therapistId) {
    if (
        !mongoose.Types.ObjectId.isValid(clientId) ||
        !mongoose.Types.ObjectId.isValid(therapistId)
    ) {
        return null;
    }
    try {
        const client = await Client.exists({
            _id: clientId,
            therapist: therapistId,
            status: "active"
        });
        if (!client) return null;
        return await ClientAccount.findOne({
            client: clientId,
            therapist: therapistId,
            isActive: true
        }).select("_id");
    } catch (error) {
        console.error("Notification recipient lookup failed:", error.name);
        return null;
    }
}

async function notifyMessageReceived(message) {
    let recipient;
    if (message.receiverRole === "client") {
        const account = await findClientAccount(
            message.client,
            message.therapist
        );
        if (!account) return null;
        recipient = account._id;
    } else {
        recipient = message.therapist;
    }

    return createSafely({
        recipient,
        recipientRole: message.receiverRole,
        type: "new_message",
        title: "New message",
        message: "You have a new message in your UNFAZED inbox.",
        relatedResourceType: "message",
        relatedResourceId: message._id,
        dedupeKey: `message:${message._id}:${message.receiverRole}`
    });
}

async function notifyAppointmentEvent(appointment, eventType, options = {}) {
    const appointmentId = appointment._id;
    const clientId = appointment.client?._id || appointment.client;
    const therapistId = appointment.therapist?._id || appointment.therapist;
    const content = {
        appointment_booked: {
            title: "Appointment booked",
            message: "A therapy appointment has been scheduled for you."
        },
        appointment_cancelled: {
            title: "Appointment cancelled",
            message: "A therapy appointment has been cancelled."
        },
        appointment_rescheduled: {
            title: "Appointment rescheduled",
            message: "A therapy appointment has been rescheduled."
        },
        session_reminder: {
            title: "Upcoming session",
            message: "You have a therapy session coming up within 24 hours."
        }
    }[eventType];

    if (!content) return null;
    const reminderHours = options.reminderHours;
    if (eventType === "session_reminder" && reminderHours) {
        content.message = `You have a therapy session coming up in ${reminderHours} hour${reminderHours === 1 ? "" : "s"}.`;
    }
    const version = eventType === "session_reminder"
        ? `${appointment.appointmentDate?.getTime?.() || new Date(appointment.appointmentDate).getTime()}:${reminderHours || 24}`
        : appointment.updatedAt?.getTime?.() || Date.now();

    const recipients = [{
        recipient: therapistId,
        recipientRole: "therapist"
    }];
    const account = await findClientAccount(clientId, therapistId);
    if (account) {
        recipients.push({
            recipient: account._id,
            recipientRole: "client"
        });
    }
    const inAppResults = await Promise.all(recipients.map(({ recipient, recipientRole }) =>
        createSafely({
            ...content,
            recipient,
            recipientRole,
            type: eventType,
            relatedResourceType: "appointment",
            relatedResourceId: appointmentId,
            dedupeKey: `appointment:${appointmentId}:${eventType}:${version}:${recipientRole}`
        })
    ));
    const deliveryResults = await deliverAppointmentNotification({
        appointment,
        eventType,
        reminderHours,
        now: options.now
    });
    return { inAppResults, deliveryResults };
}

async function notifyPaymentCaptured(purchase) {
    if (
        purchase?.status !== "paid" ||
        typeof purchase.paymentId !== "string" ||
        !purchase.paymentId.trim() ||
        !purchase.paymentVerifiedAt
    ) {
        return null;
    }

    const purchaseId = purchase._id;
    const therapistId = purchase.therapist?._id || purchase.therapist;
    const clientId = purchase.client?._id || purchase.client;
    const recipients = [
        {
            recipient: therapistId,
            recipientRole: "therapist",
            message: "A client package payment was captured successfully."
        }
    ];
    const account = await findClientAccount(clientId, therapistId);
    if (account) {
        recipients.push({
            recipient: account._id,
            recipientRole: "client",
            message: "Your package payment was confirmed successfully."
        });
    }

    return Promise.all(recipients.map(({ recipient, recipientRole, message }) =>
        createSafely({
            recipient,
            recipientRole,
            type: "payment_captured",
            title: "Payment successful",
            message,
            relatedResourceType: "purchase",
            relatedResourceId: purchaseId,
            dedupeKey: `payment:${purchaseId}:${recipientRole}`
        })
    ));
}

async function notifyInvitationAccepted(invitation) {
    const invitationId = invitation._id;
    const therapistId = invitation.therapist?._id || invitation.therapist;
    return createSafely({
        recipient: therapistId,
        recipientRole: "therapist",
        type: "invitation_accepted",
        title: "Client portal activated",
        message: "A client has accepted their portal invitation.",
        relatedResourceType: "invitation",
        relatedResourceId: invitationId,
        dedupeKey: `invitation:${invitationId}:accepted`
    });
}

module.exports = {
    createNotification,
    notifyMessageReceived,
    notifyAppointmentEvent,
    notifyPaymentCaptured,
    notifyInvitationAccepted
};
