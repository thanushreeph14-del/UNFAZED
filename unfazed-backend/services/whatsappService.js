const E164_PATTERN = /^\+[1-9]\d{7,14}$/;
const TEMPLATE_ENVIRONMENTS = {
    appointment_booked: "WHATSAPP_TEMPLATE_APPOINTMENT_BOOKED",
    appointment_cancelled: "WHATSAPP_TEMPLATE_APPOINTMENT_CANCELLED",
    appointment_rescheduled: "WHATSAPP_TEMPLATE_APPOINTMENT_RESCHEDULED",
    reminder_24h: "WHATSAPP_TEMPLATE_REMINDER_24H",
    reminder_1h: "WHATSAPP_TEMPLATE_REMINDER_1H"
};

function getTemplateName(eventType, reminderHours) {
    const key = eventType === "session_reminder"
        ? `reminder_${reminderHours}h`
        : eventType;
    return process.env[TEMPLATE_ENVIRONMENTS[key]];
}

function isConfigured(eventType, reminderHours) {
    return Boolean(
        process.env.WHATSAPP_ACCESS_TOKEN &&
        process.env.WHATSAPP_PHONE_NUMBER_ID &&
        process.env.WHATSAPP_API_VERSION &&
        process.env.WHATSAPP_TEMPLATE_LANGUAGE &&
        getTemplateName(eventType, reminderHours)
    );
}

function formatAppointmentDate(date, timeZone) {
    return new Intl.DateTimeFormat("en", {
        dateStyle: "long",
        timeStyle: "short",
        timeZone
    }).format(new Date(date));
}

async function sendAppointmentTemplate({
    phone,
    clientName,
    therapistName,
    appointment,
    timeZone,
    eventType,
    reminderHours
}) {
    if (!isConfigured(eventType, reminderHours)) {
        return {
            status: "not_configured",
            error: "WhatsApp Cloud API or approved template configuration is incomplete."
        };
    }
    if (!E164_PATTERN.test(String(phone || ""))) {
        return {
            status: "failed",
            failureCategory: "permanent",
            error: "Recipient phone number must use E.164 format."
        };
    }

    const templateName = getTemplateName(eventType, reminderHours);
    const copy = eventType === "session_reminder"
        ? `Reminder: your therapy appointment is in ${reminderHours} hour${reminderHours === 1 ? "" : "s"}.`
        : {
            appointment_booked: "Your therapy appointment is confirmed.",
            appointment_cancelled: "Your therapy appointment has been cancelled.",
            appointment_rescheduled: "Your therapy appointment has been rescheduled."
        }[eventType];

    let timeout;
    try {
        const controller = new AbortController();
        timeout = setTimeout(() => controller.abort(), 15000);
        const response = await fetch(
            `https://graph.facebook.com/${encodeURIComponent(process.env.WHATSAPP_API_VERSION)}/${encodeURIComponent(process.env.WHATSAPP_PHONE_NUMBER_ID)}/messages`,
            {
                signal: controller.signal,
                method: "POST",
                headers: {
                    Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    messaging_product: "whatsapp",
                    to: phone.slice(1),
                    type: "template",
                    template: {
                        name: templateName,
                        language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE },
                        components: [{
                            type: "body",
                            parameters: [
                                { type: "text", text: String(clientName || "there").slice(0, 200) },
                                { type: "text", text: String(therapistName || "your therapist").slice(0, 200) },
                                { type: "text", text: formatAppointmentDate(appointment.appointmentDate, timeZone).slice(0, 200) },
                                { type: "text", text: copy }
                            ]
                        }]
                    }
                })
            }
        );
        const responseBody = await response.json().catch(() => ({}));
        clearTimeout(timeout);
        if (!response.ok) {
            const providerError = responseBody.error || {};
            console.error("WhatsApp provider rejected delivery:", {
                status: response.status,
                code: providerError.code || "UNKNOWN",
                type: providerError.type || "ProviderError"
            });
            return {
                status: "failed",
                failureCategory:
                    response.status === 425 ||
                    response.status === 429
                        ? "transient"
                        : response.status === 408 ||
                            response.status >= 500
                            ? "unknown_outcome"
                            : "permanent",
                error: `WhatsApp API request failed (${String(providerError.code || response.status).slice(0, 40)}).`
            };
        }

        const providerMessageId = String(responseBody.messages?.[0]?.id || "");
        if (!providerMessageId) {
            console.error("WhatsApp provider response was missing a message ID:", {
                status: response.status,
                success: false
            });
            return {
                status: "failed",
                failureCategory: "permanent",
                error: "WhatsApp API response did not include a message ID."
            };
        }
        console.info("WhatsApp provider response:", {
            status: response.status,
            success: true,
            providerMessageId
        });
        return { status: "sent", providerMessageId };
    } catch (error) {
        if (timeout) clearTimeout(timeout);
        console.error("WhatsApp provider request failed:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });
        return {
            status: "failed",
            failureCategory:
                ["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "EAI_AGAIN"]
                    .includes(String(error.code || "").toUpperCase())
                    ? "transient"
                    : error.name === "AbortError" ||
                        error.name === "TypeError" ||
                        ["ECONNRESET", "ETIMEDOUT", "ESOCKET"]
                            .includes(String(error.code || "").toUpperCase())
                        ? "unknown_outcome"
                        : "permanent",
            error: `WhatsApp API request failed (${String(error.code || error.name || "provider error").slice(0, 100)}).`
        };
    }
}

module.exports = {
    isConfigured,
    sendAppointmentTemplate,
    E164_PATTERN,
    TEMPLATE_ENVIRONMENTS
};
