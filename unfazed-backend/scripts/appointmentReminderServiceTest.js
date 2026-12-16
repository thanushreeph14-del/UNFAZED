const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const mongoose = require("mongoose");
const Notification = require("../models/Notification");
const Therapist = require("../models/Therapist");
const Client = require("../models/Client");
const nodemailer = require("nodemailer");
const emailService = require("../services/emailService");
const whatsappService = require("../services/whatsappService");
const {
    deliverAppointmentNotification
} = require("../services/appointmentDeliveryService");
const Appointment = require("../models/Appointment");
const {
    getDueReminderHours,
    processSessionReminders,
    SCHEDULER_EXPRESSION,
    DEFAULT_RETRY_SCHEDULE,
    getRetryScheduleExpression,
    validateNotificationSchedulerConfig
} = require("../services/notificationScheduler");
const {
    updateNotificationSettings
} = require("../controllers/notificationController");

const originalEnvironment = { ...process.env };
const originalTransportFactory = nodemailer.createTransport;
const originalFetch = global.fetch;
const originalNotificationCreate = Notification.create;
const originalNotificationFindOne = Notification.findOne;
const originalNotificationFindOneAndUpdate = Notification.findOneAndUpdate;
const originalNotificationFindByIdAndUpdate = Notification.findByIdAndUpdate;
const originalTherapistFindById = Therapist.findById;
const originalTherapistFindByIdAndUpdate = Therapist.findByIdAndUpdate;
const originalClientFindOne = Client.findOne;
const originalAppointmentFind = Appointment.find;

after(() => {
    process.env = originalEnvironment;
    nodemailer.createTransport = originalTransportFactory;
    global.fetch = originalFetch;
    Notification.create = originalNotificationCreate;
    Notification.findOne = originalNotificationFindOne;
    Notification.findOneAndUpdate = originalNotificationFindOneAndUpdate;
    Notification.findByIdAndUpdate = originalNotificationFindByIdAndUpdate;
    Therapist.findById = originalTherapistFindById;
    Therapist.findByIdAndUpdate = originalTherapistFindByIdAndUpdate;
    Client.findOne = originalClientFindOne;
    Appointment.find = originalAppointmentFind;
});

function clearProviderEnvironment() {
    for (const key of Object.keys(process.env)) {
        if (
            key.startsWith("SMTP_") ||
            key === "EMAIL_FROM" ||
            key === "RESEND_API_KEY" ||
            key.startsWith("WHATSAPP_")
        ) {
            delete process.env[key];
        }
    }
}

test("email service reports incomplete SMTP configuration without sending", async () => {
    clearProviderEnvironment();
    assert.equal(emailService.isConfigured(), false);
    assert.deepEqual(
        await emailService.sendAppointmentEmail({
            email: "client@example.test"
        }),
        {
            status: "not_configured",
            error: "Email provider configuration is incomplete."
        }
    );
});

test("email service validates configuration and records provider failures", async () => {
    clearProviderEnvironment();
    Object.assign(process.env, {
        SMTP_HOST: "smtp.example.test",
        SMTP_PORT: "587",
        SMTP_SECURE: "false",
        SMTP_USER: "synthetic-user",
        SMTP_PASS: "synthetic-password",
        EMAIL_FROM: "UNFAZED <appointments@example.test>"
    });
    assert.equal(emailService.isConfigured(), true);

    nodemailer.createTransport = () => ({
        sendMail: async () => {
            throw Object.assign(new Error("synthetic transport failure"), {
                code: "ECONNECTION"
            });
        }
    });
    const result = await emailService.sendAppointmentEmail({
        email: "client@example.test",
        clientName: "Synthetic Client",
        therapistName: "Synthetic Therapist",
        appointment: { appointmentDate: new Date("2026-12-10T10:00:00Z") },
        timeZone: "UTC",
        eventType: "appointment_booked"
    });
    assert.equal(result.status, "failed");
    assert.equal(result.failureCategory, "transient");
    assert.match(result.error, /ECONNECTION/);
    assert.doesNotMatch(result.error, /synthetic-password/);
});

test("email service only reports acceptance after the SMTP server confirms it", async () => {
    clearProviderEnvironment();
    Object.assign(process.env, {
        SMTP_HOST: "smtp.example.test",
        SMTP_PORT: "587",
        SMTP_SECURE: "false",
        SMTP_USER: "synthetic-user",
        SMTP_PASS: "synthetic-password",
        EMAIL_FROM: "UNFAZED <appointments@example.test>"
    });
    nodemailer.createTransport = () => ({
        sendMail: async () => ({
            accepted: ["client@example.test"],
            messageId: "synthetic-email-id"
        })
    });
    const result = await emailService.sendAppointmentEmail({
        email: "client@example.test",
        clientName: "Synthetic Client",
        therapistName: "Synthetic Therapist",
        appointment: { appointmentDate: new Date("2026-12-10T10:00:00Z") },
        timeZone: "UTC",
        eventType: "appointment_booked"
    });
    assert.deepEqual(result, {
        status: "sent",
        providerMessageId: "synthetic-email-id"
    });

    nodemailer.createTransport = () => ({
        sendMail: async () => ({
            accepted: [],
            messageId: "synthetic-unaccepted-id"
        })
    });
    const rejected = await emailService.sendAppointmentEmail({
        email: "client@example.test",
        clientName: "Synthetic Client",
        therapistName: "Synthetic Therapist",
        appointment: { appointmentDate: new Date("2026-12-10T10:00:00Z") },
        timeZone: "UTC",
        eventType: "appointment_booked"
    });
    assert.equal(rejected.status, "failed");
    assert.equal(rejected.providerMessageId, undefined);

    nodemailer.createTransport = () => ({
        sendMail: async () => ({
            accepted: [],
            rejected: ["client@example.test"],
            messageId: "synthetic-temporary-rejection",
            response: "450 Temporary mail server failure"
        })
    });
    const temporaryRejection = await emailService.sendAppointmentEmail({
        email: "client@example.test",
        clientName: "Synthetic Client",
        therapistName: "Synthetic Therapist",
        appointment: { appointmentDate: new Date("2026-12-10T10:00:00Z") },
        timeZone: "UTC",
        eventType: "appointment_booked"
    });
    assert.equal(temporaryRejection.failureCategory, "transient");
});

test("WhatsApp service handles missing configuration and provider rejection", async () => {
    clearProviderEnvironment();
    assert.equal(whatsappService.isConfigured("session_reminder", 24), false);
    const unconfigured = await whatsappService.sendAppointmentTemplate({
        phone: "+14155550123",
        appointment: { appointmentDate: new Date() },
        timeZone: "UTC",
        eventType: "session_reminder",
        reminderHours: 24
    });
    assert.equal(unconfigured.status, "not_configured");

    Object.assign(process.env, {
        WHATSAPP_ACCESS_TOKEN: "synthetic-token",
        WHATSAPP_PHONE_NUMBER_ID: "synthetic-phone-id",
        WHATSAPP_API_VERSION: "v22.0",
        WHATSAPP_TEMPLATE_LANGUAGE: "en_US",
        WHATSAPP_TEMPLATE_REMINDER_24H: "approved_reminder"
    });
    let requestCount = 0;
    const invalidRecipient = await whatsappService.sendAppointmentTemplate({
        phone: "4155550123",
        appointment: { appointmentDate: new Date() },
        timeZone: "UTC",
        eventType: "session_reminder",
        reminderHours: 24
    });
    assert.equal(invalidRecipient.status, "failed");
    assert.match(invalidRecipient.error, /E\.164/);
    global.fetch = async (url, options) => {
        requestCount += 1;
        assert.match(url, /synthetic-phone-id\/messages$/);
        assert.equal(options.method, "POST");
        assert.match(options.headers.Authorization, /synthetic-token/);
        return {
            ok: false,
            status: 400,
            json: async () => ({
                error: { code: 132001, type: "OAuthException" }
            })
        };
    };
    const result = await whatsappService.sendAppointmentTemplate({
        phone: "+14155550123",
        clientName: "Synthetic Client",
        therapistName: "Synthetic Therapist",
        appointment: { appointmentDate: new Date("2026-12-10T10:00:00Z") },
        timeZone: "UTC",
        eventType: "session_reminder",
        reminderHours: 24
    });
    assert.equal(requestCount, 1);
    assert.equal(result.status, "failed");
    assert.equal(result.failureCategory, "permanent");
    assert.match(result.error, /132001/);

    global.fetch = async () => ({
        ok: false,
        status: 503,
        json: async () => ({ error: { code: 2, type: "ServerError" } })
    });
    const transient = await whatsappService.sendAppointmentTemplate({
        phone: "+14155550123",
        clientName: "Synthetic Client",
        therapistName: "Synthetic Therapist",
        appointment: { appointmentDate: new Date("2026-12-10T10:00:00Z") },
        timeZone: "UTC",
        eventType: "session_reminder",
        reminderHours: 24
    });
    assert.equal(transient.status, "failed");
    assert.equal(transient.failureCategory, "unknown_outcome");

    global.fetch = async () => ({
        ok: false,
        status: 429,
        json: async () => ({ error: { code: 4, type: "RateLimitError" } })
    });
    const retryable = await whatsappService.sendAppointmentTemplate({
        phone: "+14155550123",
        clientName: "Synthetic Client",
        therapistName: "Synthetic Therapist",
        appointment: { appointmentDate: new Date("2026-12-10T10:00:00Z") },
        timeZone: "UTC",
        eventType: "session_reminder",
        reminderHours: 24
    });
    assert.equal(retryable.status, "failed");
    assert.equal(retryable.failureCategory, "transient");

    global.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({ messages: [{ id: "wamid.synthetic" }] })
    });
    const accepted = await whatsappService.sendAppointmentTemplate({
        phone: "+14155550123",
        clientName: "Synthetic Client",
        therapistName: "Synthetic Therapist",
        appointment: { appointmentDate: new Date("2026-12-10T10:00:00Z") },
        timeZone: "UTC",
        eventType: "session_reminder",
        reminderHours: 24
    });
    assert.equal(accepted.status, "sent");
    assert.equal(accepted.providerMessageId, "wamid.synthetic");

    global.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({})
    });
    const unverified = await whatsappService.sendAppointmentTemplate({
        phone: "+14155550123",
        clientName: "Synthetic Client",
        therapistName: "Synthetic Therapist",
        appointment: { appointmentDate: new Date("2026-12-10T10:00:00Z") },
        timeZone: "UTC",
        eventType: "session_reminder",
        reminderHours: 24
    });
    assert.equal(unverified.status, "failed");
    assert.match(unverified.error, /message ID/);
});

test("reminder scheduling selects 24-hour and 1-hour windows, not past appointments", () => {
    const now = new Date("2026-12-07T10:00:00Z");
    assert.deepEqual(
        getDueReminderHours(new Date(now.getTime() + 23 * 60 * 60 * 1000), now),
        [24]
    );
    assert.deepEqual(
        getDueReminderHours(new Date(now.getTime() + 30 * 60 * 1000), now),
        [1]
    );
    assert.deepEqual(
        getDueReminderHours(new Date(now.getTime() - 1), now),
        []
    );
    assert.equal(SCHEDULER_EXPRESSION, "*/5 * * * *");
});

test("notification retry scheduler validates and accepts configured cron settings", () => {
    const keys = [
        "NOTIFICATION_RETRY_SCHEDULE",
        "NOTIFICATION_RETRY_MAX_ATTEMPTS",
        "NOTIFICATION_RETRY_BASE_DELAY_MS",
        "NOTIFICATION_RETRY_MAX_DELAY_MS",
        "NOTIFICATION_DELIVERY_CLAIM_LEASE_MS",
        "NOTIFICATION_RETRY_BATCH_SIZE"
    ];
    const previous = Object.fromEntries(
        keys.map((key) => [key, process.env[key]])
    );
    Object.assign(process.env, {
        NOTIFICATION_RETRY_SCHEDULE: "*/2 * * * *",
        NOTIFICATION_RETRY_MAX_ATTEMPTS: "5",
        NOTIFICATION_RETRY_BASE_DELAY_MS: "1000",
        NOTIFICATION_RETRY_MAX_DELAY_MS: "5000",
        NOTIFICATION_DELIVERY_CLAIM_LEASE_MS: "30000",
        NOTIFICATION_RETRY_BATCH_SIZE: "10"
    });

    try {
        assert.equal(DEFAULT_RETRY_SCHEDULE, "* * * * *");
        assert.equal(getRetryScheduleExpression(), "*/2 * * * *");
        assert.equal(validateNotificationSchedulerConfig(), "*/2 * * * *");
        process.env.NOTIFICATION_RETRY_SCHEDULE = "not-a-cron";
        assert.throws(getRetryScheduleExpression, /valid cron expression/);
    } finally {
        for (const key of keys) {
            if (previous[key] === undefined) delete process.env[key];
            else process.env[key] = previous[key];
        }
    }
});

test("scheduler excludes cancelled and past appointments", async () => {
    const now = new Date("2026-12-07T10:00:00Z");
    const scheduled = {
        _id: new mongoose.Types.ObjectId(),
        status: "scheduled",
        appointmentDate: new Date(now.getTime() + 23 * 60 * 60 * 1000)
    };
    const cancelled = {
        _id: new mongoose.Types.ObjectId(),
        status: "cancelled",
        appointmentDate: new Date(now.getTime() + 30 * 60 * 1000)
    };
    const past = {
        _id: new mongoose.Types.ObjectId(),
        status: "scheduled",
        appointmentDate: new Date(now.getTime() - 1000)
    };
    let requestedFilter;
    Appointment.find = (filter) => {
        requestedFilter = filter;
        return {
            sort() { return this; },
            skip() { return this; },
            limit() { return this; },
            lean: async () => [scheduled, cancelled, past].filter((item) =>
                item.status === filter.status &&
                item.appointmentDate > filter.appointmentDate.$gt &&
                item.appointmentDate <= filter.appointmentDate.$lte
            )
        };
    };
    const calls = [];
    await processSessionReminders({
        now,
        notifyAppointmentEvent: async (...args) => calls.push(args)
    });
    assert.equal(requestedFilter.status, "scheduled");
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0]._id, scheduled._id);
    assert.deepEqual(calls[0][2], { reminderHours: 24 });
});

test("scheduler processes reminders beyond its batch size", async () => {
    const now = new Date("2026-12-07T10:00:00Z");
    const scheduled = Array.from({ length: 205 }, () => ({
        _id: new mongoose.Types.ObjectId(),
        status: "scheduled",
        appointmentDate: new Date(now.getTime() + 23 * 60 * 60 * 1000)
    }));
    let offset = 0;
    let limit = 0;
    Appointment.find = () => ({
        sort() { return this; },
        skip(value) {
            offset = value;
            return this;
        },
        limit(value) {
            limit = value;
            return this;
        },
        lean: async () => scheduled.slice(offset, offset + limit)
    });
    const calls = [];
    const count = await processSessionReminders({
        now,
        notifyAppointmentEvent: async (...args) => calls.push(args)
    });
    assert.equal(count, scheduled.length);
    assert.equal(calls.length, scheduled.length);
});

test("therapist preferences gate reminder delivery and tenant filtering scopes clients", async () => {
    const therapistId = new mongoose.Types.ObjectId();
    const clientId = new mongoose.Types.ObjectId();
    const appointmentId = new mongoose.Types.ObjectId();
    let clientQuery;
    let clientBelongsToTherapist = true;
    let createCount = 0;
    let preferences = {
        emailEnabled: false,
        whatsappEnabled: false,
        reminderHours: []
    };
    Therapist.findById = () => ({
        select: async () => ({
            _id: therapistId,
            name: "Synthetic Therapist",
            notificationPreferences: preferences
        })
    });
    Client.findOne = (query) => {
        clientQuery = query;
        return {
            select: async () => clientBelongsToTherapist
                ? {
                    _id: clientId,
                    therapist: therapistId,
                    name: "Synthetic Client",
                    email: "client@example.test"
                }
                : null
        };
    };
    Notification.create = async () => {
        createCount += 1;
        return {};
    };
    await deliverAppointmentNotification({
        appointment: {
            _id: appointmentId,
            therapist: therapistId,
            client: clientId,
            appointmentDate: new Date(Date.now() + 60 * 60 * 1000)
        },
        eventType: "session_reminder",
        reminderHours: 1
    });
    assert.equal(clientQuery.therapist.toString(), therapistId.toString());
    assert.equal(createCount, 0);

    preferences = {
        emailEnabled: true,
        whatsappEnabled: false,
        reminderHours: [1]
    };
    clientBelongsToTherapist = false;
    await deliverAppointmentNotification({
        appointment: {
            _id: appointmentId,
            therapist: therapistId,
            client: clientId,
            appointmentDate: new Date(Date.now() + 60 * 60 * 1000)
        },
        eventType: "session_reminder",
        reminderHours: 1
    });
    assert.equal(clientQuery.therapist.toString(), therapistId.toString());
    assert.equal(createCount, 0);
});

test("database delivery reservation prevents duplicate reminders", async () => {
    const therapistId = new mongoose.Types.ObjectId();
    const clientId = new mongoose.Types.ObjectId();
    const appointmentId = new mongoose.Types.ObjectId();
    const records = new Map();
    let sendCount = 0;

    Therapist.findById = () => ({
        select: async () => ({
            _id: therapistId,
            name: "Synthetic Therapist",
            notificationPreferences: {
                emailEnabled: true,
                whatsappEnabled: false,
                reminderHours: [24],
                timeZone: "UTC"
            }
        })
    });
    Client.findOne = (query) => {
        assert.equal(query.therapist.toString(), therapistId.toString());
        return {
            select: async () => ({
                _id: clientId,
                therapist: therapistId,
                name: "Synthetic Client",
                email: "client@example.test"
            })
        };
    };
    Notification.create = async (record) => {
        if (records.has(record.dedupeKey)) {
            throw Object.assign(new Error("duplicate key"), { code: 11000 });
        }
        const saved = {
            ...record,
            _id: new mongoose.Types.ObjectId(),
            deliveryStatus: record.deliveryStatus || "pending",
            attemptCount: 0,
            nextRetryAt: null
        };
        records.set(record.dedupeKey, saved);
        return saved;
    };
    Notification.findOne = async ({ dedupeKey }) => records.get(dedupeKey);
    Notification.findOneAndUpdate = async (filter, update) => {
        const record = Array.from(records.values()).find(
            (item) => item._id.toString() === filter._id.toString()
        );
        if (!record) return null;
        if (filter.deliveryStatus === "processing") {
            if (
                record.deliveryStatus !== "processing" ||
                record.claimToken !== filter.claimToken
            ) {
                return null;
            }
        } else if (!["pending", "retrying"].includes(record.deliveryStatus)) {
            return null;
        }
        Object.assign(record, update.$set || {});
        if (update.$inc) {
            for (const [key, value] of Object.entries(update.$inc)) {
                record[key] = (record[key] || 0) + value;
            }
        }
        for (const key of Object.keys(update.$unset || {})) {
            delete record[key];
        }
        return record;
    };
    const originalSendEmail = emailService.sendAppointmentEmail;
    emailService.sendAppointmentEmail = async () => {
        sendCount += 1;
        return { status: "sent", providerMessageId: "synthetic-provider-id" };
    };

    try {
        const appointment = {
            _id: appointmentId,
            therapist: therapistId,
            client: clientId,
            appointmentDate: new Date(Date.now() + 23 * 60 * 60 * 1000),
            timeZone: "UTC"
        };
        await deliverAppointmentNotification({
            appointment,
            eventType: "session_reminder",
            reminderHours: 24
        });
        await deliverAppointmentNotification({
            appointment,
            eventType: "session_reminder",
            reminderHours: 24
        });
        assert.equal(sendCount, 1);
        assert.equal(records.size, 1);
        assert.equal(
            Array.from(records.values())[0].deliveryStatus,
            "sent"
        );
    } finally {
        emailService.sendAppointmentEmail = originalSendEmail;
    }
});

test("notification preferences validate input and update only the signed-in therapist", async () => {
    const therapistId = new mongoose.Types.ObjectId();
    let updateFilter;
    let updatedPreferences = {};
    let updateCalls = 0;
    Therapist.findByIdAndUpdate = async (id, update) => {
        updateCalls += 1;
        updateFilter = id;
        updatedPreferences = {
            ...updatedPreferences,
            ...Object.fromEntries(
                Object.entries(update.$set).map(([key, value]) => [
                    key.replace("notificationPreferences.", ""),
                    value
                ])
            )
        };
        return { _id: therapistId };
    };
    Therapist.findById = () => ({
        select: async () => ({
            notificationPreferences: updatedPreferences
        })
    });

    const invalidResponse = {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
    await updateNotificationSettings({
        therapistId,
        body: { reminderHours: [2] }
    }, invalidResponse);
    assert.equal(invalidResponse.statusCode, 400);
    assert.equal(updateCalls, 0);

    const response = {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
    await updateNotificationSettings({
        therapistId,
        body: {
            emailEnabled: true,
            whatsappEnabled: false,
            reminderHours: [1],
            timeZone: "Asia/Kolkata"
        }
    }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(updateFilter.toString(), therapistId.toString());
    assert.deepEqual(response.body.settings.reminderHours, [1]);
    assert.equal(response.body.settings.emailEnabled, true);
    assert.equal("WHATSAPP_ACCESS_TOKEN" in response.body, false);
});
