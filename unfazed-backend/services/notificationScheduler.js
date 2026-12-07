const cron = require("node-cron");
const Appointment = require("../models/Appointment");
const {
    notifyAppointmentEvent
} = require("./notificationService");
const {
    processDueNotificationRetries,
    getDeliveryConfig
} = require("./appointmentDeliveryService");

const SCHEDULER_EXPRESSION = "*/5 * * * *";
const DEFAULT_RETRY_SCHEDULE = "* * * * *";
const BATCH_SIZE = 200;
let task;
let retryTask;
let processing = false;

function getRetryScheduleExpression() {
    const expression = process.env.NOTIFICATION_RETRY_SCHEDULE ||
        DEFAULT_RETRY_SCHEDULE;
    if (!cron.validate(expression)) {
        throw new TypeError("NOTIFICATION_RETRY_SCHEDULE must be a valid cron expression");
    }
    return expression;
}

function validateNotificationSchedulerConfig() {
    getDeliveryConfig();
    return getRetryScheduleExpression();
}

function getDueReminderHours(appointmentDate, now = new Date()) {
    const appointmentTime = new Date(appointmentDate).getTime();
    const remaining = appointmentTime - now.getTime();
    if (!Number.isFinite(appointmentTime) || remaining <= 0) return [];

    const due = [];
    if (remaining <= 24 * 60 * 60 * 1000 && remaining > 60 * 60 * 1000) {
        due.push(24);
    }
    if (remaining <= 60 * 60 * 1000) due.push(1);
    return due;
}

async function processSessionReminders(options = {}) {
    if (processing) return 0;
    processing = true;
    try {
        const now = options.now || new Date();
        const filter = {
            status: "scheduled",
            appointmentDate: {
                $gt: now,
                $lte: new Date(now.getTime() + 24 * 60 * 60 * 1000)
            }
        };
        let offset = 0;
        let processed = 0;
        while (true) {
            const appointments = await Appointment.find(filter)
                .sort({ appointmentDate: 1 })
                .skip(offset)
                .limit(BATCH_SIZE)
                .lean();

            for (const appointment of appointments) {
                for (const reminderHours of getDueReminderHours(
                    appointment.appointmentDate,
                    now
                )) {
                    await (options.notifyAppointmentEvent || notifyAppointmentEvent)(
                        appointment,
                        "session_reminder",
                        { reminderHours }
                    );
                }
            }
            processed += appointments.length;
            if (appointments.length < BATCH_SIZE) break;
            offset += appointments.length;
        }
        return processed;
    } finally {
        processing = false;
    }
}

function startSessionReminderScheduler() {
    validateNotificationSchedulerConfig();
    if (!task) {
        processSessionReminders().catch((error) => {
            console.error("Session reminder scheduler failed:", error.name);
        });
        task = cron.schedule(SCHEDULER_EXPRESSION, () => {
            processSessionReminders().catch((error) => {
                console.error("Session reminder scheduler failed:", error.name);
            });
        });
    }
    if (!retryTask) {
        const runRetries = () => {
            processDueNotificationRetries().catch((error) => {
                console.error("Notification retry scheduler failed:", error.name);
            });
        };
        runRetries();
        retryTask = cron.schedule(getRetryScheduleExpression(), runRetries);
    }
}

function stopSessionReminderScheduler() {
    if (task) task.stop();
    if (retryTask) retryTask.stop();
    task = null;
    retryTask = null;
}

module.exports = {
    processSessionReminders,
    startSessionReminderScheduler,
    stopSessionReminderScheduler,
    getDueReminderHours,
    SCHEDULER_EXPRESSION,
    DEFAULT_RETRY_SCHEDULE,
    getRetryScheduleExpression,
    validateNotificationSchedulerConfig
};
