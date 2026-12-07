const nodemailer = require("nodemailer");
const { getAllowedOrigins } = require("../config/cors");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TRANSIENT_SMTP_CODES = new Set([
    "ECONNECTION",
    "ECONNREFUSED",
    "EHOSTUNREACH",
    "ENETUNREACH",
    "EAI_AGAIN",
    "EDNS"
]);
const UNKNOWN_OUTCOME_SMTP_CODES = new Set([
    "ETIMEDOUT",
    "ECONNRESET",
    "ESOCKET"
]);

function getSmtpFailureCategory(error) {
    const responseText = String(error?.response || "");
    const responseMatch = responseText.match(/^\s*([45]\d\d)\b/);
    const responseCode = Number(
        error?.responseCode || responseMatch?.[1] || 0
    );
    if (responseCode >= 400 && responseCode < 500) return "transient";
    if (responseCode >= 500 && responseCode < 600) return "permanent";
    const code = String(error?.code || "").toUpperCase();
    if (TRANSIENT_SMTP_CODES.has(code)) return "transient";
    if (UNKNOWN_OUTCOME_SMTP_CODES.has(code)) return "unknown_outcome";
    return "permanent";
}

function getEmailAddress(value) {
    const match = String(value || "").match(/<([^<>]+)>$/);
    return match ? match[1].trim() : String(value || "").trim();
}

function isConfigured() {
    const port = Number(process.env.SMTP_PORT);
    return Boolean(
        process.env.SMTP_HOST &&
        Number.isInteger(port) &&
        port > 0 &&
        port < 65536 &&
        process.env.SMTP_USER &&
        process.env.SMTP_PASSWORD &&
        process.env.SMTP_FROM &&
        EMAIL_PATTERN.test(getEmailAddress(process.env.SMTP_FROM))
    );
}

function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;"
    })[character]);
}

function getAppointmentCopy(eventType, reminderHours) {
    if (eventType === "appointment_booked") {
        return {
            subject: "Your UNFAZED appointment is confirmed",
            heading: "Appointment confirmed",
            message: "Your therapy appointment has been confirmed."
        };
    }
    if (eventType === "appointment_cancelled") {
        return {
            subject: "Your UNFAZED appointment was cancelled",
            heading: "Appointment cancelled",
            message: "Your therapy appointment has been cancelled."
        };
    }
    if (eventType === "appointment_rescheduled") {
        return {
            subject: "Your UNFAZED appointment was rescheduled",
            heading: "Appointment rescheduled",
            message: "Your therapy appointment has been rescheduled."
        };
    }
    return {
        subject: `UNFAZED appointment reminder: ${reminderHours} hour${reminderHours === 1 ? "" : "s"}`,
        heading: "Upcoming appointment",
        message: `This is a reminder that you have a therapy appointment in ${reminderHours} hour${reminderHours === 1 ? "" : "s"}.`
    };
}

function formatAppointmentDate(date, timeZone) {
    return new Intl.DateTimeFormat("en", {
        dateStyle: "long",
        timeStyle: "short",
        timeZone
    }).format(new Date(date));
}

function buildAppointmentEmail({
    clientName,
    therapistName,
    appointment,
    timeZone,
    eventType,
    reminderHours
}) {
    const copy = getAppointmentCopy(eventType, reminderHours);
    const details = [
        ["Therapist", therapistName],
        ["Date and time", formatAppointmentDate(appointment.appointmentDate, timeZone)]
    ];
    const rows = details.map(([label, value]) =>
        `<tr><td style="padding:10px 0;color:#6b756d">${escapeHtml(label)}</td><td style="padding:10px 0;text-align:right;color:#1b281f;font-weight:600">${escapeHtml(value)}</td></tr>`
    ).join("");

    return {
        subject: copy.subject,
        html: `<div style="background:#f4f3ee;padding:32px 12px;font-family:Arial,sans-serif;color:#1b281f"><div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden"><div style="background:#17251c;padding:24px 32px;color:#fff"><div style="font-size:22px;letter-spacing:4px;font-weight:700">UNFAZED<span style="color:#d6ad63">.</span></div><div style="font-size:11px;letter-spacing:2px;color:#c6cec7;margin-top:5px">THERAPY, WITH CARE</div></div><div style="padding:32px"><p style="font-size:14px;color:#536057">Hello ${escapeHtml(clientName)},</p><h1 style="font-size:24px;margin:12px 0;color:#1b281f">${escapeHtml(copy.heading)}</h1><p style="line-height:1.6;color:#536057">${escapeHtml(copy.message)}</p><table style="width:100%;margin-top:22px;border-collapse:collapse;border-top:1px solid #e6e9e5;border-bottom:1px solid #e6e9e5">${rows}</table><p style="font-size:13px;line-height:1.6;color:#6b756d;margin-top:24px">If you have questions about this appointment, please contact your therapist directly.</p><p style="font-size:13px;color:#536057;margin-top:24px">Warmly,<br/>The UNFAZED team</p></div></div></div>`
    };
}

function buildPasswordResetUrl(role, token, frontendUrl = process.env.FRONTEND_URL) {
    if (
        !["therapist", "client"].includes(role) ||
        typeof token !== "string" ||
        !/^[a-f0-9]{64}$/i.test(token)
    ) {
        throw new Error("Invalid password reset link parameters.");
    }

    let url;
    try {
        url = new URL(frontendUrl);
    } catch {
        throw new Error("FRONTEND_URL must be a valid HTTP or HTTPS URL.");
    }
    if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        (process.env.NODE_ENV === "production" && url.protocol !== "https:")
    ) {
        throw new Error("FRONTEND_URL must be a trusted secure web origin.");
    }
    if (!getAllowedOrigins().includes(url.origin)) {
        throw new Error("FRONTEND_URL must be included in configured CORS origins.");
    }

    url.pathname = role === "therapist"
        ? "/reset-password"
        : "/client-reset-password";
    url.search = "";
    url.hash = new URLSearchParams({ token }).toString();
    return url.toString();
}

function buildPasswordResetEmail({ name, role, resetUrl }) {
    if (!["therapist", "client"].includes(role)) {
        throw new Error("Invalid password reset email role.");
    }
    const accountType = role === "therapist" ? "therapist" : "client";
    const greeting = name ? `Hello ${escapeHtml(name)},` : "Hello,";
    const safeUrl = escapeHtml(resetUrl);

    return {
        subject: "Reset your UNFAZED password",
        html: `<div style="background:#f4f3ee;padding:32px 12px;font-family:Arial,sans-serif;color:#1b281f"><div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden"><div style="background:#17251c;padding:24px 32px;color:#fff"><div style="font-size:22px;letter-spacing:4px;font-weight:700">UNFAZED<span style="color:#d6ad63">.</span></div><div style="font-size:11px;letter-spacing:2px;color:#c6cec7;margin-top:5px">THERAPY, WITH CARE</div></div><div style="padding:32px"><p style="font-size:14px;color:#536057">${greeting}</p><h1 style="font-size:24px;margin:12px 0;color:#1b281f">Reset your password</h1><p style="line-height:1.6;color:#536057">We received a request to reset the password for your UNFAZED ${accountType} account. Use the secure link below within 15 minutes. If you did not request this, you can ignore this email.</p><p style="margin:28px 0"><a href="${safeUrl}" style="display:inline-block;background:#d6ad63;color:#17251c;padding:13px 22px;border-radius:8px;font-weight:700;text-decoration:none">Reset password</a></p><p style="font-size:12px;line-height:1.6;color:#6b756d">For your security, this link can only be used once. Do not share it with anyone.</p><p style="font-size:13px;color:#536057;margin-top:24px">Warmly,<br/>The UNFAZED team</p></div></div></div>`
    };
}

async function sendHtmlEmail({ email, subject, html }) {
    if (!isConfigured()) {
        return { status: "not_configured", error: "SMTP configuration is incomplete." };
    }
    if (!EMAIL_PATTERN.test(String(email || ""))) {
        return {
            status: "failed",
            failureCategory: "permanent",
            error: "Recipient email address is invalid."
        };
    }

    try {
        const port = Number(process.env.SMTP_PORT);
        const transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port,
            secure: process.env.SMTP_SECURE === "true" || port === 465,
            connectionTimeout: 10000,
            greetingTimeout: 10000,
            socketTimeout: 15000,
            auth: {
                user: process.env.SMTP_USER,
                pass: process.env.SMTP_PASSWORD
            }
        });
        const providerResponse = await transporter.sendMail({
            from: process.env.SMTP_FROM,
            to: email,
            subject,
            html
        });
        const recipientAccepted = Array.isArray(providerResponse.accepted) &&
            providerResponse.accepted.some((address) =>
                String(address).toLowerCase() === email.toLowerCase()
            );
        if (!recipientAccepted || !providerResponse.messageId) {
            console.error("Email provider did not confirm recipient acceptance:", {
                recipientAccepted,
                hasProviderMessageId: Boolean(providerResponse.messageId)
            });
            return {
                status: "failed",
                failureCategory: getSmtpFailureCategory(providerResponse),
                error: "SMTP server did not confirm recipient acceptance."
            };
        }
        return {
            status: "sent",
            providerMessageId: String(providerResponse.messageId || "")
        };
    } catch (error) {
        console.error("Email provider delivery failed:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });
        return {
            status: "failed",
            failureCategory: getSmtpFailureCategory(error),
            error: `SMTP delivery failed (${String(error.code || error.name || "provider error").slice(0, 100)}).`
        };
    }
}

async function sendAppointmentEmail(details) {
    if (!isConfigured()) {
        return { status: "not_configured", error: "SMTP configuration is incomplete." };
    }
    const content = buildAppointmentEmail(details);
    return sendHtmlEmail({
        email: details.email,
        subject: content.subject,
        html: content.html
    });
}

async function sendPasswordResetEmail({ email, name, role, resetUrl }) {
    if (!isConfigured()) {
        return { status: "not_configured", error: "SMTP configuration is incomplete." };
    }
    const content = buildPasswordResetEmail({ name, role, resetUrl });
    return sendHtmlEmail({
        email,
        subject: content.subject,
        html: content.html
    });
}

module.exports = {
    isConfigured,
    sendAppointmentEmail,
    sendPasswordResetEmail,
    buildAppointmentEmail,
    buildPasswordResetUrl,
    buildPasswordResetEmail,
    EMAIL_PATTERN,
    getEmailAddress
};
