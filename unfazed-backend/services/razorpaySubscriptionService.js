const crypto = require("crypto");

const razorpay = require("../config/razorpay");
const Subscription = require("../models/Subscription");
const { TIERS } = require("../config/subscriptionTiers");

const SUBSCRIPTION_EVENTS = new Set([
    "subscription.created",
    "subscription.authenticated",
    "subscription.activated",
    "subscription.charged",
    "subscription.pending",
    "subscription.halted",
    "subscription.paused",
    "subscription.resumed",
    "subscription.cancelled",
    "subscription.completed",
    "subscription.expired",
    "payment.authorized",
    "payment.captured",
    "payment.failed"
]);

function getConfiguredPlanId(tier) {
    if (!["professional", "premium"].includes(tier)) return null;
    return process.env[`RAZORPAY_PLAN_${tier.toUpperCase()}_ID`]?.trim() || null;
}

function getAppStatus(providerStatus) {
    switch (providerStatus) {
        case "active":
            return "active";
        case "authenticated":
        case "created":
        case "pending":
            return "pending";
        case "halted":
            return "halted";
        case "paused":
            return "paused";
        case "cancelled":
            return "cancelled";
        case "completed":
            return "completed";
        case "expired":
            return "expired";
        default:
            return null;
    }
}

function getSubscriptionValidationChecks(providerSubscription, subscription, tier) {
    const tierSupported = ["professional", "premium"].includes(tier) &&
        Object.prototype.hasOwnProperty.call(TIERS, tier);
    const therapistId = subscription.therapist?.toString();
    return {
        subscriptionIdMatches:
            providerSubscription.id === subscription.razorpaySubscriptionId,
        planIdMatches:
            providerSubscription.plan_id === subscription.razorpayPlanId,
        configuredPlanMatches:
            tierSupported &&
            subscription.razorpayPlanId === getConfiguredPlanId(tier),
        tierSupported,
        therapistOwnershipMatches:
            typeof therapistId === "string" &&
            providerSubscription.notes?.therapistId === therapistId,
        providerTierMatches:
            providerSubscription.notes?.tier === tier,
        providerStatusSupported:
            getAppStatus(providerSubscription.status) !== null
    };
}

function applyProviderSubscriptionState(subscription, providerSubscription, tier) {
    const mappedStatus = getAppStatus(providerSubscription.status);
    if (!mappedStatus) return null;

    subscription.razorpayStatus = providerSubscription.status;
    const periodStart = providerDate(providerSubscription.current_start);
    const periodEnd = providerDate(providerSubscription.current_end);
    const renewalDate = periodEnd ||
        providerDate(providerSubscription.charge_at);
    if (periodStart) subscription.currentPeriodStart = periodStart;
    if (periodEnd) subscription.currentPeriodEnd = periodEnd;
    if (renewalDate) subscription.renewalDate = renewalDate;
    subscription.cancelAtCycleEnd =
        providerSubscription.cancel_at_cycle_end === true ||
        providerSubscription.cancel_at_cycle_end === 1;
    subscription.status = mappedStatus;

    if (mappedStatus === "active") {
        subscription.tier = tier;
        subscription.requestedTier = tier;
        subscription.paymentProvider = "razorpay";
        subscription.startDate =
            periodStart ||
            providerDate(providerSubscription.start_at) ||
            providerDate(providerSubscription.created_at) ||
            subscription.startDate ||
            new Date();
        subscription.endDate = null;
        subscription.cancelledAt = null;
    } else if ([
        "pending",
        "halted",
        "paused",
        "cancelled",
        "completed",
        "expired"
    ].includes(mappedStatus)) {
        subscription.tier = "free";
        if (["cancelled", "completed", "expired"].includes(mappedStatus)) {
            subscription.endDate =
                providerDate(providerSubscription.ended_at) ||
                periodEnd ||
                new Date();
            subscription.renewalDate = null;
            subscription.cancelAtCycleEnd = false;
            if (mappedStatus === "cancelled") {
                subscription.cancelledAt = subscription.endDate;
            }
        }
    }

    return mappedStatus;
}

function providerDate(seconds) {
    const timestamp = Number(seconds);
    if (!Number.isSafeInteger(timestamp) || timestamp <= 0) return null;
    const date = new Date(timestamp * 1000);
    return Number.isNaN(date.getTime()) ? null : date;
}

function verifySubscriptionSignature(subscriptionId, paymentId, signature) {
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (
        !secret ||
        typeof subscriptionId !== "string" ||
        typeof paymentId !== "string" ||
        typeof signature !== "string" ||
        !/^[a-f0-9]{64}$/i.test(signature)
    ) {
        return false;
    }

    const expected = crypto
        .createHmac("sha256", secret)
        .update(`${paymentId}|${subscriptionId}`)
        .digest("hex");
    const expectedBuffer = Buffer.from(expected, "hex");
    const receivedBuffer = Buffer.from(signature, "hex");
    return expectedBuffer.length === receivedBuffer.length &&
        crypto.timingSafeEqual(expectedBuffer, receivedBuffer);
}

function getProviderError(error) {
    if (!error || typeof error !== "object") return null;
    if (error.error && typeof error.error === "object") {
        return error.error;
    }
    const responseError = error.response?.data?.error;
    return responseError && typeof responseError === "object"
        ? responseError
        : null;
}

function getHttpStatus(error) {
    if (!error || typeof error !== "object") return null;
    const status = Number(
        error.statusCode ||
        error.response?.status ||
        error.error?.statusCode
    );
    return Number.isInteger(status) && status >= 100 && status <= 599
        ? status
        : null;
}

function redactDiagnosticText(value) {
    if (typeof value !== "string" || !value) return null;
    let safeText = value;
    for (const secret of [
        process.env.RAZORPAY_KEY_ID,
        process.env.RAZORPAY_KEY_SECRET,
        process.env.RAZORPAY_WEBHOOK_SECRET
    ]) {
        if (typeof secret === "string" && secret.length >= 8) {
            safeText = safeText.split(secret).join("[REDACTED]");
        }
    }

    return safeText
        .replace(/\brzp_(?:test|live)_[A-Za-z0-9_-]+\b/gi, "[REDACTED_API_KEY]")
        .replace(/\b(?:pay|sub|order|cus|plan|inv|rfnd|plink)_[A-Za-z0-9_-]+\b/gi, "[REDACTED_PAYMENT_ID]")
        .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[REDACTED_TOKEN]")
        .replace(/\b[a-f0-9]{64}\b/gi, "[REDACTED_SIGNATURE]")
        .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]")
        .replace(/\+?\d[\d(). -]{7,}\d/g, "[REDACTED_PHONE]")
        .replace(
            /((?:razorpay[_-])?(?:key[_-]?secret|webhook[_-]?secret|signature|token|authorization|password)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
            "$1[REDACTED]"
        )
        .slice(0, 4000);
}

function normalizeRazorpayRequestError(operation, error) {
    const source = error && typeof error === "object" ? error : {};
    const providerError = getProviderError(source);
    const description = providerError?.description ||
        source.razorpayDescription ||
        source.description;
    const message = source.message ||
        description ||
        (typeof error === "string" ? error : "Razorpay API request failed");
    const normalized = new Error(message);
    normalized.name = "RazorpayApiError";
    normalized.operation = operation;
    normalized.statusCode = getHttpStatus(source);
    normalized.razorpayCode =
        providerError?.code || source.razorpayCode || source.code || null;
    normalized.razorpayDescription = description || null;
    if (typeof source.stack === "string") {
        normalized.providerStack = source.stack;
    }
    return normalized;
}

function getSafeRazorpayErrorDetails(error) {
    const source = error && typeof error === "object" ? error : {};
    const providerError = getProviderError(source);
    const description = source.razorpayDescription ||
        providerError?.description ||
        source.description;
    const message = source.message ||
        description ||
        (typeof error === "string" ? error : "Unknown error");

    return {
        operation: redactDiagnosticText(source.operation),
        name: redactDiagnosticText(source.name) ||
            (providerError ? "RazorpayApiError" : "Error"),
        message: redactDiagnosticText(message) || "Unknown error",
        stack: redactDiagnosticText(
            source.providerStack || source.stack
        ),
        httpStatus: getHttpStatus(source),
        razorpayCode: redactDiagnosticText(
            source.razorpayCode || providerError?.code || source.code
        ),
        razorpayDescription: redactDiagnosticText(description)
    };
}

function upsertBillingHistory(subscription, payment, eventName) {
    const paymentId = typeof payment?.id === "string" ? payment.id : "";
    if (!paymentId) return;

    let status;
    if (eventName === "payment.failed" || payment.status === "failed") {
        status = "failed";
    } else if (payment.status === "captured" || payment.captured === true) {
        status = "captured";
    } else {
        status = "authorized";
    }

    const existing = subscription.billingHistory.find(
        (entry) => entry.paymentId === paymentId
    );
    const details = {
        paymentId,
        eventName,
        status,
        amount: Number.isSafeInteger(Number(payment.amount))
            ? Number(payment.amount)
            : null,
        currency: payment.currency || "INR",
        occurredAt: providerDate(payment.created_at) || new Date()
    };

    if (existing) {
        if (existing.status !== "captured" || status === "captured") {
            Object.assign(existing, details);
        }
    } else {
        subscription.billingHistory.push(details);
    }
}

async function saveWebhookSubscription(subscription, eventId) {
    try {
        await subscription.save();
        return { status: "processed", subscription };
    } catch (error) {
        if (error.name !== "VersionError") throw error;
        const latest = await Subscription.findById(subscription._id);
        if (latest?.subscriptionWebhookEventIds.includes(eventId)) {
            return { status: "duplicate", subscription: latest };
        }
        throw error;
    }
}

async function processSubscriptionWebhook(eventName, body, eventId) {
    if (!SUBSCRIPTION_EVENTS.has(eventName)) {
        return { status: "unsupported" };
    }

    if (
        typeof eventId !== "string" ||
        !/^[A-Za-z0-9_-]{1,200}$/.test(eventId)
    ) {
        return { status: "invalid_event_id" };
    }

    const subscriptionEntity = body?.payload?.subscription?.entity;
    const payment = body?.payload?.payment?.entity;
    const subscriptionId =
        subscriptionEntity?.id || payment?.subscription_id;
    if (typeof subscriptionId !== "string") {
        return { status: "missing_subscription" };
    }

    const subscription = await Subscription.findOne({
        razorpaySubscriptionId: subscriptionId
    });
    if (!subscription) return { status: "unknown_subscription" };
    if (subscription.subscriptionWebhookEventIds.includes(eventId)) {
        return { status: "duplicate", subscription };
    }

    const providerSubscription = await razorpay.subscriptions.fetch(
        subscriptionId
    );
    const expectedPlanId = subscription.razorpayPlanId;
    const expectedTier = subscription.requestedTier || subscription.tier;
    const tierSupported = Object.prototype.hasOwnProperty.call(
        TIERS,
        expectedTier
    );
    const paymentSubscriptionIdPresent =
        payment?.subscription_id !== undefined &&
        payment?.subscription_id !== null;
    const checks = {
        ...getSubscriptionValidationChecks(
            providerSubscription,
            subscription,
            expectedTier
        ),
        paymentIdPresent: !payment ||
            typeof payment.id === "string" && payment.id.length > 0,
        paymentSubscriptionIdMatches: !paymentSubscriptionIdPresent ||
            payment.subscription_id === subscriptionId,
        amountMatchesPaise: !payment ||
            Number(payment.amount) === TIERS[expectedTier]?.billing.amountInPaise,
        currencyIsINR: !payment || payment.currency === "INR",
        paymentStatusMatchesEvent: !payment || (
            eventName === "payment.failed"
                ? payment.status === "failed"
                : eventName === "subscription.charged" ||
                    eventName === "payment.captured"
                    ? payment.status === "captured" ||
                        payment.captured === true
                    : ["authorized", "captured"].includes(payment.status) ||
                        payment.captured === true
        )
    };
    const failedChecks = Object.values(checks).some((passed) => !passed);
    if (failedChecks) {
        console.warn("Razorpay subscription webhook checks:", {
            ...Object.fromEntries(
                Object.entries(checks).map(([name, passed]) => [
                    name,
                    passed ? "PASS" : "FAIL"
                ])
            ),
            paymentSubscriptionIdPresent
        });
    }

    if (
        !checks.subscriptionIdMatches ||
        !checks.planIdMatches ||
        !checks.configuredPlanMatches ||
        !checks.tierSupported
    ) {
        return { status: "subscription_mismatch" };
    }
    if (
        !checks.therapistOwnershipMatches ||
        !checks.providerTierMatches
    ) {
        return { status: "ownership_mismatch" };
    }
    if (!checks.providerStatusSupported) {
        return { status: "unsupported_provider_status" };
    }

    if (payment && (
        !checks.paymentIdPresent ||
        !checks.paymentSubscriptionIdMatches ||
        !checks.amountMatchesPaise ||
        !checks.currencyIsINR ||
        !checks.paymentStatusMatchesEvent
    )) {
        return { status: "payment_mismatch" };
    }
    if (!checks.providerStatusSupported) {
        return { status: "unsupported_provider_status" };
    }

    if (payment) {
        upsertBillingHistory(subscription, payment, eventName);
        if (
            payment.status === "captured" ||
            payment.captured === true
        ) {
            subscription.razorpayPaymentId = payment.id;
            subscription.lastPaymentAt =
                providerDate(payment.created_at) || new Date();
        }
    }

    if (
        eventName === "payment.failed" &&
        providerSubscription.status === "active"
    ) {
        // A failed attempt alone does not end an active subscription; Razorpay
        // reports `halted` when its retry policy actually stops entitlement.
        subscription.subscriptionWebhookEventIds.push(eventId);
        subscription.subscriptionWebhookEventIds =
            subscription.subscriptionWebhookEventIds.slice(-500);
        return saveWebhookSubscription(subscription, eventId);
    }

    const mappedStatus = applyProviderSubscriptionState(
        subscription,
        providerSubscription,
        expectedTier
    );
    if (!mappedStatus) return { status: "unsupported_provider_status" };

    subscription.subscriptionWebhookEventIds.push(eventId);
    subscription.subscriptionWebhookEventIds =
        subscription.subscriptionWebhookEventIds.slice(-500);
    return saveWebhookSubscription(subscription, eventId);
}

module.exports = {
    SUBSCRIPTION_EVENTS,
    getConfiguredPlanId,
    getAppStatus,
    getSubscriptionValidationChecks,
    applyProviderSubscriptionState,
    providerDate,
    normalizeRazorpayRequestError,
    getSafeRazorpayErrorDetails,
    upsertBillingHistory,
    verifySubscriptionSignature,
    processSubscriptionWebhook
};
