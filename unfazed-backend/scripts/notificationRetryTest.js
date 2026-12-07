const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const Appointment = require("../models/Appointment");
const Client = require("../models/Client");
const Notification = require("../models/Notification");
const Therapist = require("../models/Therapist");
const emailService = require("../services/emailService");
const whatsappService = require("../services/whatsappService");
const {
    deliverAppointmentNotification,
    processDueNotificationRetries
} = require("../services/appointmentDeliveryService");

const originalEnvironment = { ...process.env };
const originalSendAppointmentEmail = emailService.sendAppointmentEmail;
const originalSendAppointmentTemplate = whatsappService.sendAppointmentTemplate;
let replicaSet;
let therapist;
let client;
let appointment;

process.env.NOTIFICATION_RETRY_MAX_ATTEMPTS = "3";
process.env.NOTIFICATION_RETRY_BASE_DELAY_MS = "1000";
process.env.NOTIFICATION_RETRY_MAX_DELAY_MS = "8000";
process.env.NOTIFICATION_DELIVERY_CLAIM_LEASE_MS = "30000";
process.env.NOTIFICATION_RETRY_BATCH_SIZE = "25";

before(async () => {
    replicaSet = await MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    const isolatedUri = replicaSet.getUri("unfazed_notification_retry_test");
    assert.match(isolatedUri, /^mongodb:\/\/127\.0\.0\.1:/);
    await mongoose.connect(isolatedUri);
});

after(async () => {
    process.env = originalEnvironment;
    emailService.sendAppointmentEmail = originalSendAppointmentEmail;
    whatsappService.sendAppointmentTemplate = originalSendAppointmentTemplate;
    await mongoose.disconnect();
    if (replicaSet) await replicaSet.stop();
});

beforeEach(async () => {
    process.env.NOTIFICATION_RETRY_MAX_ATTEMPTS = "3";
    process.env.NOTIFICATION_RETRY_MAX_DELAY_MS = "8000";
    await Promise.all([
        Appointment.deleteMany({}),
        Client.deleteMany({}),
        Notification.deleteMany({}),
        Therapist.deleteMany({})
    ]);

    const suffix = new mongoose.Types.ObjectId().toString();
    therapist = await Therapist.create({
        name: "Synthetic Therapist",
        email: `${suffix}@example.test`,
        passwordHash: "synthetic-password-hash",
        slug: `therapist-${suffix}`,
        notificationPreferences: {
            emailEnabled: true,
            whatsappEnabled: false,
            reminderHours: [24, 1],
            timeZone: "UTC"
        }
    });
    client = await Client.create({
        therapist: therapist._id,
        name: "Synthetic Client",
        email: `client-${suffix}@example.test`,
        phone: "+14155550123",
        status: "active"
    });
    const start = new Date(Date.now() + 48 * 60 * 60 * 1000);
    appointment = await Appointment.create({
        therapist: therapist._id,
        client: client._id,
        appointmentDate: start,
        endDate: new Date(start.getTime() + 60 * 60 * 1000),
        status: "scheduled",
        timeZone: "UTC"
    });
    emailService.sendAppointmentEmail = async () => ({
        status: "not_configured",
        error: "Provider calls are disabled unless explicitly mocked."
    });
    whatsappService.sendAppointmentTemplate = async () => ({
        status: "not_configured",
        error: "Provider calls are disabled unless explicitly mocked."
    });
});

async function createDelivery(eventType = "appointment_booked", channel = "email", now = new Date()) {
    const response = await deliverAppointmentNotification({
        appointment,
        eventType,
        reminderHours: eventType === "session_reminder" ? 24 : undefined,
        now
    });
    const record = await Notification.findOne({
        relatedResourceId: appointment._id,
        type: eventType,
        channel
    });
    assert.ok(record);
    return { response, record };
}

test("temporary email failure retries with exponential backoff then succeeds", async () => {
    const now = new Date("2026-02-01T10:00:00.000Z");
    let sendCount = 0;
    emailService.sendAppointmentEmail = async () => {
        sendCount += 1;
        return sendCount === 1
            ? {
                status: "failed",
                failureCategory: "transient",
                error: "Synthetic connection timeout"
            }
            : { status: "sent", providerMessageId: "synthetic-email-id" };
    };

    const { record: firstAttempt } = await createDelivery(
        "appointment_booked",
        "email",
        now
    );
    assert.equal(firstAttempt.deliveryStatus, "retrying");
    assert.equal(firstAttempt.attemptCount, 1);
    assert.equal(firstAttempt.lastAttemptedAt.getTime(), now.getTime());
    assert.equal(firstAttempt.nextRetryAt.getTime(), now.getTime() + 1000);
    assert.equal(firstAttempt.failureCategory, "transient");

    await processDueNotificationRetries({
        now: new Date(firstAttempt.nextRetryAt.getTime())
    });
    const delivered = await Notification.findById(firstAttempt._id);
    assert.equal(sendCount, 2);
    assert.equal(delivered.deliveryStatus, "sent");
    assert.equal(delivered.attemptCount, 2);
    assert.equal(delivered.providerMessageId, "synthetic-email-id");
    assert.equal(delivered.nextRetryAt, null);
});

test("temporary WhatsApp failure is retried and accepted by the provider mock", async () => {
    await Therapist.findByIdAndUpdate(therapist._id, {
        "notificationPreferences.whatsappEnabled": true,
        "notificationPreferences.emailEnabled": false
    });
    let sendCount = 0;
    whatsappService.sendAppointmentTemplate = async () => {
        sendCount += 1;
        return sendCount === 1
            ? {
                status: "failed",
                failureCategory: "transient",
                error: "Synthetic provider timeout"
            }
            : { status: "sent", providerMessageId: "synthetic-whatsapp-id" };
    };
    const now = new Date("2026-02-01T10:00:00.000Z");

    const { record } = await createDelivery(
        "appointment_booked",
        "whatsapp",
        now
    );
    await processDueNotificationRetries({ now: record.nextRetryAt });

    const delivered = await Notification.findById(record._id);
    assert.equal(sendCount, 2);
    assert.equal(delivered.deliveryStatus, "sent");
    assert.equal(delivered.providerMessageId, "synthetic-whatsapp-id");
});

test("permanent delivery failure is final and never scheduled for retry", async () => {
    let sendCount = 0;
    emailService.sendAppointmentEmail = async () => {
        sendCount += 1;
        return {
            status: "failed",
            failureCategory: "permanent",
            error: "Synthetic invalid recipient"
        };
    };
    const { record } = await createDelivery();

    assert.equal(record.deliveryStatus, "failed");
    assert.equal(record.attemptCount, 1);
    assert.equal(record.nextRetryAt, null);
    assert.equal(record.failureCategory, "permanent");
    assert.equal(await processDueNotificationRetries({
        now: new Date(Date.now() + 60000)
    }), 0);
    assert.equal(sendCount, 1);
});

test("exponential backoff is capped and retry attempts end at the configured maximum", async () => {
    process.env.NOTIFICATION_RETRY_MAX_ATTEMPTS = "4";
    process.env.NOTIFICATION_RETRY_MAX_DELAY_MS = "2000";
    const now = new Date("2026-02-01T10:00:00.000Z");
    let sendCount = 0;
    emailService.sendAppointmentEmail = async () => {
        sendCount += 1;
        return {
            status: "failed",
            failureCategory: "transient",
            error: "Synthetic transient failure"
        };
    };
    const { record } = await createDelivery("appointment_booked", "email", now);
    assert.equal(record.nextRetryAt.getTime(), now.getTime() + 1000);

    const firstRetryTime = new Date(record.nextRetryAt.getTime());
    await processDueNotificationRetries({ now: firstRetryTime });
    const secondAttempt = await Notification.findById(record._id);
    assert.equal(secondAttempt.deliveryStatus, "retrying");
    assert.equal(secondAttempt.attemptCount, 2);
    assert.equal(
        secondAttempt.nextRetryAt.getTime(),
        firstRetryTime.getTime() + 2000
    );

    const secondRetryTime = new Date(secondAttempt.nextRetryAt.getTime());
    await processDueNotificationRetries({ now: secondRetryTime });
    const thirdAttempt = await Notification.findById(record._id);
    assert.equal(thirdAttempt.deliveryStatus, "retrying");
    assert.equal(thirdAttempt.attemptCount, 3);
    assert.equal(
        thirdAttempt.nextRetryAt.getTime(),
        secondRetryTime.getTime() + 2000
    );

    const thirdRetryTime = new Date(thirdAttempt.nextRetryAt.getTime());
    await processDueNotificationRetries({ now: thirdRetryTime });
    const exhausted = await Notification.findById(record._id);
    assert.equal(exhausted.deliveryStatus, "failed");
    assert.equal(exhausted.attemptCount, 4);
    assert.equal(exhausted.failureCategory, "exhausted");
    assert.equal(exhausted.nextRetryAt, null);

    await processDueNotificationRetries({
        now: new Date(thirdRetryTime.getTime() + 60000)
    });
    assert.equal(sendCount, 4);
});

test("concurrent retry workers claim one due notification", async () => {
    const now = new Date("2026-02-01T10:00:00.000Z");
    let sendCount = 0;
    emailService.sendAppointmentEmail = async () => ({
        status: "failed",
        failureCategory: "transient",
        error: "Synthetic initial failure"
    });
    const { record } = await createDelivery("appointment_booked", "email", now);

    let unblockProvider;
    emailService.sendAppointmentEmail = async () => {
        sendCount += 1;
        await new Promise((resolve) => {
            unblockProvider = resolve;
        });
        return { status: "sent", providerMessageId: "synthetic-once" };
    };
    const dueAt = new Date(record.nextRetryAt.getTime());
    const firstWorker = processDueNotificationRetries({ now: dueAt });
    for (let attempt = 0; attempt < 50 && !unblockProvider; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.equal(typeof unblockProvider, "function");
    const secondWorker = processDueNotificationRetries({ now: dueAt });
    await secondWorker;
    unblockProvider();
    await firstWorker;

    const delivered = await Notification.findById(record._id);
    assert.equal(sendCount, 1);
    assert.equal(delivered.deliveryStatus, "sent");
});

test("stale processing deliveries are recovered without risking a duplicate send", async () => {
    let sendCount = 0;
    emailService.sendAppointmentEmail = async () => {
        sendCount += 1;
        return { status: "sent", providerMessageId: "unexpected" };
    };
    const now = new Date("2026-02-01T10:00:00.000Z");
    const record = await Notification.create({
        recipient: therapist._id,
        recipientRole: "therapist",
        type: "appointment_booked",
        title: "Appointment confirmation",
        message: "Synthetic delivery",
        relatedResourceType: "appointment",
        relatedResourceId: appointment._id,
        channel: "email",
        deliveryStatus: "processing",
        attemptCount: 1,
        claimToken: "stale-claim",
        claimExpiresAt: new Date(now.getTime() - 1),
        dedupeKey: `stale:${appointment._id}`
    });

    await processDueNotificationRetries({ now });
    const recovered = await Notification.findById(record._id);
    assert.equal(sendCount, 0);
    assert.equal(recovered.deliveryStatus, "failed");
    assert.equal(recovered.failureCategory, "unknown_outcome");
    assert.match(recovered.deliveryError, /outcome is unknown/);
    assert.equal(recovered.attemptCount, 1);
});

test("due delivery at the retry limit is finalized without another provider call", async () => {
    process.env.NOTIFICATION_RETRY_MAX_ATTEMPTS = "1";
    let sendCount = 0;
    emailService.sendAppointmentEmail = async () => {
        sendCount += 1;
        return { status: "sent", providerMessageId: "unexpected" };
    };
    const now = new Date("2026-02-01T10:00:00.000Z");
    const record = await Notification.create({
        recipient: therapist._id,
        recipientRole: "therapist",
        type: "appointment_booked",
        title: "Appointment confirmation",
        message: "Synthetic delivery",
        relatedResourceType: "appointment",
        relatedResourceId: appointment._id,
        channel: "email",
        deliveryStatus: "retrying",
        attemptCount: 1,
        nextRetryAt: new Date(now.getTime() - 1),
        dedupeKey: `stale-at-limit:${appointment._id}`
    });

    await processDueNotificationRetries({ now });
    const finalized = await Notification.findById(record._id);
    assert.equal(sendCount, 0);
    assert.equal(finalized.deliveryStatus, "failed");
    assert.equal(finalized.failureCategory, "exhausted");
    assert.equal(finalized.attemptCount, 1);
});

test("pending reservation left before a provider call is safely retried", async () => {
    let sendCount = 0;
    emailService.sendAppointmentEmail = async () => {
        sendCount += 1;
        return { status: "sent", providerMessageId: "synthetic-pending-recovery" };
    };
    const now = new Date("2026-02-01T10:00:00.000Z");
    const record = await Notification.create({
        recipient: therapist._id,
        recipientRole: "therapist",
        type: "appointment_booked",
        title: "Appointment confirmation",
        message: "Synthetic delivery",
        relatedResourceType: "appointment",
        relatedResourceId: appointment._id,
        channel: "email",
        deliveryStatus: "pending",
        attemptCount: 0,
        dedupeKey: `pending-recovery:${appointment._id}`
    });

    await processDueNotificationRetries({ now });
    const recovered = await Notification.findById(record._id);
    assert.equal(sendCount, 1);
    assert.equal(recovered.deliveryStatus, "sent");
    assert.equal(recovered.attemptCount, 1);
});

test("retries skip inactive clients and disabled therapist preferences", async () => {
    let sendCount = 0;
    emailService.sendAppointmentEmail = async () => {
        sendCount += 1;
        return {
            status: "failed",
            failureCategory: "transient",
            error: "Synthetic temporary failure"
        };
    };
    const now = new Date("2026-02-01T10:00:00.000Z");
    const { record: inactiveDelivery } = await createDelivery(
        "appointment_booked",
        "email",
        now
    );
    await Client.findByIdAndUpdate(client._id, { status: "inactive" });
    await processDueNotificationRetries({ now: inactiveDelivery.nextRetryAt });
    const inactiveResult = await Notification.findById(inactiveDelivery._id);
    assert.equal(inactiveResult.deliveryStatus, "skipped");
    assert.equal(inactiveResult.failureCategory, "recipient_unavailable");
    assert.equal(sendCount, 1);

    await Client.findByIdAndUpdate(client._id, { status: "active" });
    const { record: preferenceDelivery } = await createDelivery(
        "appointment_rescheduled",
        "email",
        now
    );
    await Therapist.findByIdAndUpdate(therapist._id, {
        "notificationPreferences.emailEnabled": false
    });
    await processDueNotificationRetries({ now: preferenceDelivery.nextRetryAt });
    const preferenceResult = await Notification.findById(preferenceDelivery._id);
    assert.equal(preferenceResult.deliveryStatus, "skipped");
    assert.equal(preferenceResult.failureCategory, "preference_disabled");
    assert.equal(sendCount, 2);
});

test("reminders are not retried for cancelled appointments", async () => {
    let sendCount = 0;
    emailService.sendAppointmentEmail = async () => {
        sendCount += 1;
        return {
            status: "failed",
            failureCategory: "transient",
            error: "Synthetic temporary failure"
        };
    };
    const now = new Date();
    await Therapist.findByIdAndUpdate(therapist._id, {
        "notificationPreferences.whatsappEnabled": false
    });
    const reminder = await deliverAppointmentNotification({
        appointment,
        eventType: "session_reminder",
        reminderHours: 24,
        now
    });
    const record = await Notification.findOne({
        relatedResourceId: appointment._id,
        type: "session_reminder",
        channel: "email"
    });
    assert.equal(record.deliveryStatus, "retrying");
    await Appointment.findByIdAndUpdate(appointment._id, { status: "cancelled" });
    await processDueNotificationRetries({ now: record.nextRetryAt });
    const skipped = await Notification.findById(record._id);
    assert.equal(skipped.deliveryStatus, "skipped");
    assert.equal(sendCount, 1);
    assert.equal(reminder.length, 1);
});
