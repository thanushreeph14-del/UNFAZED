const nodemailer = require("nodemailer");
const { isIP } = require("node:net");
const { getAllowedOrigins } = require("../config/cors");
const googleGmailService = require("./googleGmailService");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_API_URL = "https://api.resend.com/emails";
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
        error?.responseCode || error?.status || responseMatch?.[1] || 0
    );
    if (responseCode >= 400 && responseCode < 500) return "transient";
    if (responseCode >= 500 && responseCode < 600) return "permanent";
    if (error?.name === "AbortError" || error?.name === "TimeoutError") {
        return "transient";
    }
    const code = String(error?.code || "").toUpperCase();
    if (TRANSIENT_SMTP_CODES.has(code)) return "transient";
    if (UNKNOWN_OUTCOME_SMTP_CODES.has(code)) return "unknown_outcome";
    return "permanent";
}

function getEmailAddress(value) {
    const match = String(value || "").match(/<([^<>]+)>$/);
    return match ? match[1].trim() : String(value || "").trim();
}

function getSmtpConfiguration(environment = process.env) {
    const config = {
        host: String(environment.SMTP_HOST || "").trim(),
        port: String(environment.SMTP_PORT || "").trim(),
        secure: String(environment.SMTP_SECURE || "").trim().toLowerCase(),
        user: String(environment.SMTP_USER || "").trim(),
        password: String(environment.SMTP_PASS || ""),
        from: String(environment.EMAIL_FROM || "").trim()
    };
    const isConfigured = [
        config.host,
        config.user,
        config.password,
        config.from
    ].some(Boolean);
    if (!isConfigured) return null;

    const missing = [];
    if (!config.host) missing.push("SMTP_HOST");
    if (!config.port) missing.push("SMTP_PORT");
    if (!config.secure) missing.push("SMTP_SECURE");
    if (!config.user) missing.push("SMTP_USER");
    if (!config.password.trim()) missing.push("SMTP_PASS");
    if (!config.from) missing.push("EMAIL_FROM");
    if (missing.length) {
        throw new Error(
            `Incomplete SMTP configuration; missing: ${missing.join(", ")}`
        );
    }

    config.port = Number(config.port);
    if (
        !Number.isInteger(config.port) ||
        config.port < 1 ||
        config.port > 65535
    ) {
        throw new Error("SMTP_PORT must be an integer between 1 and 65535.");
    }
    if (!["true", "false"].includes(config.secure)) {
        throw new Error('SMTP_SECURE must be either "true" or "false".');
    }
    if (
        /[\r\n]/.test(config.from) ||
        !EMAIL_PATTERN.test(getEmailAddress(config.from))
    ) {
        throw new Error("EMAIL_FROM must contain a valid email address.");
    }

    config.secure = config.secure === "true";
    return config;
}

function validateSmtpConfiguration(environment = process.env) {
    return Boolean(getSmtpConfiguration(environment));
}

function getEmailProviderConfiguration(environment = process.env) {
    const gmail = googleGmailService.getGmailConfiguration(environment);
    if (gmail) {
        const from = String(environment.EMAIL_FROM || "").trim();
        if (
            !from ||
            /[\r\n]/.test(from) ||
            !EMAIL_PATTERN.test(getEmailAddress(from))
        ) {
            throw new Error(
                "Gmail API configuration requires a valid EMAIL_FROM value."
            );
        }
        return {
            provider: "gmail",
            ...gmail,
            from
        };
    }

    const apiKey = String(environment.RESEND_API_KEY || "").trim();
    if (apiKey) {
        const from = String(environment.EMAIL_FROM || "").trim();
        if (!from || /[\r\n]/.test(from)) {
            throw new Error(
                "RESEND_API_KEY requires a valid EMAIL_FROM value."
            );
        }
        if (!EMAIL_PATTERN.test(getEmailAddress(from))) {
            throw new Error("EMAIL_FROM must contain a valid email address.");
        }
        return { provider: "resend", apiKey, from };
    }

    const smtp = getSmtpConfiguration(environment);
    return smtp ? { provider: "smtp", ...smtp } : null;
}

function validateEmailProviderConfiguration(environment = process.env) {
    googleGmailService.validateGoogleOAuthConfiguration(environment);
    return Boolean(getEmailProviderConfiguration(environment));
}

function isConfigured() {
    try {
        return Boolean(getEmailProviderConfiguration());
    } catch {
        return false;
    }
}

function createSmtpTransporter(config) {
    return nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
        auth: {
            user: config.user,
            pass: config.password
        }
    });
}

async function verifyEmailConnection() {
    let config;
    try {
        config = getEmailProviderConfiguration();
    } catch (error) {
        console.error("Email provider configuration validation failed:", {
            name: error.name,
            code: error.code || "INVALID_CONFIGURATION",
            reason: error.message
        });
        return {
            status: "failed",
            error: "Email provider configuration is invalid."
        };
    }
    if (!config) return { status: "not_configured" };
    if (config.provider === "gmail") {
        try {
            await googleGmailService.getAccessToken(config);
            return { status: "verified", provider: "gmail" };
        } catch (error) {
            console.error("Gmail API authentication check failed:", {
                provider: "gmail",
                code: error.code || "GOOGLE_ACCESS_TOKEN_FAILED",
                status: error.status || undefined
            });
            return {
                status: "failed",
                provider: "gmail",
                failureCategory: getSmtpFailureCategory(error),
                error: "Gmail API authentication failed."
            };
        }
    }
    if (config.provider === "resend") {
        return { status: "ready_to_send", provider: "resend" };
    }

    try {
        await createSmtpTransporter(config).verify();
        return { status: "verified", provider: "smtp" };
    } catch (error) {
        console.error("SMTP connectivity verification failed:", {
            provider: "smtp",
            name: error.name,
            code: error.code || "UNKNOWN"
        });
        return {
            status: "failed",
            provider: "smtp",
            failureCategory: getSmtpFailureCategory(error),
            error: "SMTP connectivity verification failed."
        };
    }
}

async function sendResendEmail({ config, email, subject, html, purpose }) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
        const response = await fetch(RESEND_API_URL, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${config.apiKey}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                from: config.from,
                to: [email],
                subject,
                html
            }),
            signal: controller.signal
        });
        const result = await response.json().catch(() => null);
        if (!response.ok) {
            console.error("Email provider delivery failed:", {
                provider: "resend",
                purpose,
                outcome: "failed",
                status: response.status
            });
            return {
                status: "failed",
                failureCategory: response.status === 429 ||
                    response.status >= 500
                    ? "transient"
                    : "permanent",
                error: `Email provider delivery failed (HTTP ${response.status}).`
            };
        }
        if (!result || typeof result.id !== "string" || !result.id) {
            console.error("Email provider response did not include a message ID:", {
                provider: "resend",
                purpose,
                outcome: "unconfirmed"
            });
            return {
                status: "failed",
                failureCategory: "unknown_outcome",
                error: "Email provider did not confirm message acceptance."
            };
        }
        console.info("Email provider accepted message:", {
            provider: "resend",
            purpose,
            outcome: "accepted"
        });
        return { status: "sent", providerMessageId: result.id };
    } catch (error) {
        console.error("Email provider delivery failed:", {
            provider: "resend",
            purpose,
            outcome: "failed",
            name: error.name,
            code: error.code || "UNKNOWN"
        });
        return {
            status: "failed",
            failureCategory: getSmtpFailureCategory(error),
            error: `Email provider delivery failed (${String(error.code || error.name || "provider error").slice(0, 100)}).`
        };
    } finally {
        clearTimeout(timeout);
    }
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

function isLoopbackHostname(hostname) {
    const normalizedHostname = hostname
        .toLowerCase()
        .replace(/^\[|\]$/g, "")
        .replace(/\.$/, "");
    if (
        normalizedHostname === "localhost" ||
        normalizedHostname.endsWith(".localhost")
    ) {
        return true;
    }

    const ipVersion = isIP(normalizedHostname);
    return ipVersion === 4
        ? normalizedHostname.startsWith("127.")
        : ipVersion === 6 && normalizedHostname === "::1";
}

function isPublicResetHostname(hostname) {
    const normalizedHostname = hostname
        .toLowerCase()
        .replace(/^\[|\]$/g, "")
        .replace(/\.$/, "");
    return (
        isIP(normalizedHostname) === 0 &&
        ![
            ".localhost",
            ".local",
            ".lan",
            ".internal",
            ".home.arpa",
            ".test"
        ].some((suffix) => normalizedHostname.endsWith(suffix))
    );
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
    const isLocalDevelopmentOrigin =
        process.env.NODE_ENV !== "production" &&
        isLoopbackHostname(url.hostname);
    if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        (
            !isLocalDevelopmentOrigin &&
            (
                url.protocol !== "https:" ||
                !isPublicResetHostname(url.hostname)
            )
        )
    ) {
        throw new Error(
            "FRONTEND_URL must use a public HTTPS origin (localhost is allowed only outside production)."
        );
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

function getLoginDevice(userAgent) {
    if (typeof userAgent !== "string" || !userAgent.trim()) return "Unknown";
    return /android|iphone|ipad|ipod|mobile|tablet|windows phone|iemobile/i
        .test(userAgent)
        ? "Mobile"
        : "Desktop";
}

function getLoginBrowser(userAgent) {
    if (typeof userAgent !== "string" || !userAgent.trim()) {
        return "Not available";
    }

    const browsers = [
        [/edg(?:e|a|ios)?\//i, "Microsoft Edge"],
        [/opr\//i, "Opera"],
        [/samsungbrowser\//i, "Samsung Internet"],
        [/(?:fxios|firefox)\//i, "Mozilla Firefox"],
        [/(?:crios|chrome)\//i, "Google Chrome"],
        [/safari\//i, "Safari"],
        [/trident\/.*rv:/i, "Internet Explorer"]
    ];
    return browsers.find(([pattern]) => pattern.test(userAgent))?.[1] ||
        "Not available";
}

function buildLoginNotificationEmail({
    name,
    role,
    loginAt = new Date(),
    userAgent
}) {
    if (!["therapist", "client"].includes(role)) {
        throw new Error("Invalid login notification role.");
    }

    const accountType = role === "therapist" ? "Therapist" : "Client";
    const safeName = name ? `Hello ${escapeHtml(name)},` : "Hello,";
    const loggedInAt = new Intl.DateTimeFormat("en-US", {
        dateStyle: "full",
        timeStyle: "long",
        timeZone: "UTC"
    }).format(loginAt);
    const details = [
        ["Account role", accountType],
        ["Date and time", loggedInAt],
        ["Device", getLoginDevice(userAgent)],
        ["Browser", getLoginBrowser(userAgent)]
    ];
    const rows = details.map(([label, value]) =>
        `<tr><td style="padding:10px 0;color:#6b756d">${label}</td><td style="padding:10px 0;text-align:right;color:#1b281f;font-weight:600">${escapeHtml(value)}</td></tr>`
    ).join("");

    return {
        subject: "New login detected – UNFAZED",
        html: `<div style="background:#f4f3ee;padding:24px 12px;font-family:Arial,sans-serif;color:#1b281f"><div style="width:100%;max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden"><div style="background:#17251c;padding:24px 32px;color:#fff"><div style="font-size:22px;letter-spacing:4px;font-weight:700">UNFAZED<span style="color:#d6ad63">.</span></div><div style="font-size:11px;letter-spacing:2px;color:#c6cec7;margin-top:5px">THERAPY, WITH CARE</div></div><div style="padding:24px 32px"><p style="font-size:14px;color:#536057">${safeName}</p><h1 style="font-size:22px;margin:12px 0;color:#1b281f">New login detected</h1><p style="line-height:1.6;color:#536057">A successful sign-in was just completed for your UNFAZED ${accountType} account.</p><table role="presentation" style="width:100%;margin-top:20px;border-collapse:collapse;border-top:1px solid #e6e9e5;border-bottom:1px solid #e6e9e5">${rows}</table><div style="margin-top:22px;padding:14px 16px;border-left:3px solid #d6ad63;background:#f8f6f0"><p style="margin:0;font-size:13px;line-height:1.6;color:#536057"><strong style="color:#1b281f">Wasn't you?</strong> Change your UNFAZED password immediately. Never share your password or security links with anyone.</p></div><p style="font-size:13px;color:#536057;margin-top:24px">Warmly,<br/>The UNFAZED team</p></div></div></div>`
    };
}

async function sendHtmlEmail({ email, subject, html, purpose = "email" }) {
    let config;
    try {
        config = getEmailProviderConfiguration();
    } catch (error) {
        console.error("Email provider configuration validation failed:", {
            name: error.name,
            code: error.code || "INVALID_CONFIGURATION"
        });
        return {
            status: "not_configured",
            error: "Email provider configuration is incomplete."
        };
    }
    if (!config) {
        return {
            status: "not_configured",
            error: "Email provider configuration is incomplete."
        };
    }
    if (!EMAIL_PATTERN.test(String(email || ""))) {
        return {
            status: "failed",
            failureCategory: "permanent",
            error: "Recipient email address is invalid."
        };
    }
    console.info("Email provider selected for delivery:", {
        provider: config.provider,
        purpose
    });
    if (config.provider === "gmail") {
        try {
            const result = await googleGmailService.sendGmailEmail({
                config,
                from: config.from,
                to: email,
                subject,
                html
            });
            console.info("Email provider accepted message:", {
                provider: "gmail",
                purpose,
                outcome: "accepted"
            });
            return result;
        } catch (error) {
            const failureCategory = getSmtpFailureCategory(error);
            console.error("Email provider delivery failed:", {
                provider: "gmail",
                purpose,
                outcome: "failed",
                name: error.name || "Error",
                code: error.code || "GMAIL_API_DELIVERY_FAILED",
                status: error.status || undefined,
                failureCategory
            });
            return {
                status: "failed",
                failureCategory,
                error: `Gmail API delivery failed (${String(error.code || "provider error").slice(0, 100)}).`
            };
        }
    }
    if (config.provider === "resend") {
        return sendResendEmail({ config, email, subject, html, purpose });
    }

    try {
        const transporter = createSmtpTransporter(config);
        const providerResponse = await transporter.sendMail({
            from: config.from,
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
                provider: "smtp",
                purpose,
                outcome: "unconfirmed",
                recipientAccepted,
                hasProviderMessageId: Boolean(providerResponse.messageId)
            });
            return {
                status: "failed",
                failureCategory: getSmtpFailureCategory(providerResponse),
                error: "SMTP server did not confirm recipient acceptance."
            };
        }
        console.info("Email provider accepted message:", {
            provider: "smtp",
            purpose,
            outcome: "accepted"
        });
        return {
            status: "sent",
            providerMessageId: String(providerResponse.messageId || "")
        };
    } catch (error) {
        const failureCategory = getSmtpFailureCategory(error);
        console.error("Email provider delivery failed:", {
            provider: "smtp",
            purpose,
            outcome: "failed",
            name: error.name,
            code: error.code || "UNKNOWN",
            failureCategory
        });
        return {
            status: "failed",
            failureCategory,
            error: `SMTP delivery failed (${String(error.code || error.name || "provider error").slice(0, 100)}).`
        };
    }
}

async function sendAppointmentEmail(details) {
    if (!isConfigured()) {
        return {
            status: "not_configured",
            error: "Email provider configuration is incomplete."
        };
    }
    const content = buildAppointmentEmail(details);
    return sendHtmlEmail({
        email: details.email,
        subject: content.subject,
        html: content.html,
        purpose: "appointment"
    });
}

async function sendPasswordResetEmail({ email, name, role, resetUrl }) {
    if (!isConfigured()) {
        return {
            status: "not_configured",
            error: "Email provider configuration is incomplete."
        };
    }
    const content = buildPasswordResetEmail({ name, role, resetUrl });
    return sendHtmlEmail({
        email,
        subject: content.subject,
        html: content.html,
        purpose: "password_reset"
    });
}

async function sendLoginNotificationEmail({
    email,
    name,
    role,
    loginAt,
    userAgent
}) {
    if (!isConfigured()) {
        return {
            status: "not_configured",
            error: "Email provider configuration is incomplete."
        };
    }
    const content = buildLoginNotificationEmail({
        name,
        role,
        loginAt,
        userAgent
    });
    return sendHtmlEmail({
        email,
        subject: content.subject,
        html: content.html,
        purpose: "login_notification"
    });
}

module.exports = {
    isConfigured,
    validateSmtpConfiguration,
    validateEmailProviderConfiguration,
    verifyEmailConnection,
    sendAppointmentEmail,
    sendPasswordResetEmail,
    sendLoginNotificationEmail,
    buildAppointmentEmail,
    buildPasswordResetUrl,
    buildPasswordResetEmail,
    buildLoginNotificationEmail,
    EMAIL_PATTERN,
    getEmailAddress
};
