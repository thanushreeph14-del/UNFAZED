const crypto = require("crypto");
const razorpay = require("../config/razorpay");
const ClientPackagePurchase = require("../models/ClientPackagePurchase");
const Subscription = require("../models/Subscription");
const {
    TIERS,
    getPublicTiers
} = require("../config/subscriptionTiers");
const {
    getCurrentSubscription,
    resolveEffectiveTier,
    getUsage,
    getAvailableFeatures
} = require("../services/entitlementService");
const {
    getConfiguredPlanId,
    getAppStatus,
    getSubscriptionValidationChecks,
    applyProviderSubscriptionState,
    providerDate,
    normalizeRazorpayRequestError,
    getSafeRazorpayErrorDetails,
    upsertBillingHistory,
    verifySubscriptionSignature
} = require("../services/razorpaySubscriptionService");

const RECONCILIATION_LOCK_DURATION_MS = 5 * 60 * 1000;

async function ensureSubscriptionDocument(therapistId) {
    try {
        return await Subscription.findOneAndUpdate(
            { therapist: therapistId },
            {
                $setOnInsert: {
                    therapist: therapistId,
                    tier: "free",
                    status: "active",
                    startDate: new Date(),
                    billingCycle: "none"
                }
            },
            {
                returnDocument: "after",
                upsert: true,
                setDefaultsOnInsert: true
            }
        );
    } catch (error) {
        if (error.code !== 11000) throw error;
        return Subscription.findOne({ therapist: therapistId });
    }
}

function getPlanConfigurationError(plan, tier) {
    const expected = TIERS[tier].billing;
    return (
        plan.item?.amount !== expected.amountInPaise ||
        plan.item?.currency !== expected.currency ||
        plan.period !== expected.cycle ||
        plan.interval !== 1
    );
}

async function fetchRazorpayResource(operation, fetchResource) {
    try {
        return await fetchResource();
    } catch (error) {
        throw normalizeRazorpayRequestError(operation, error);
    }
}

async function fetchSubscriptionInvoices(subscriptionId, beforeFetch) {
    const pageSize = 100;
    const maxPages = 20;
    const invoices = [];
    let skip = 0;

    for (let page = 0; page < maxPages; page += 1) {
        await beforeFetch();
        const collection = await fetchRazorpayResource(
            "invoices.all",
            () => razorpay.invoices.all({
                subscription_id: subscriptionId,
                count: pageSize,
                skip
            })
        );
        if (!Array.isArray(collection?.items)) {
            throw new Error("Razorpay returned an invalid invoice collection.");
        }
        invoices.push(...collection.items);
        skip += collection.items.length;

        const total = Number(collection.count);
        if (
            collection.items.length < pageSize ||
            Number.isSafeInteger(total) && skip >= total
        ) {
            return invoices;
        }
        if (collection.items.length === 0) return invoices;
    }

    throw new Error("Razorpay invoice history exceeds reconciliation limit.");
}

function getValidationLog(checks) {
    return Object.fromEntries(
        Object.entries(checks).map(([name, passed]) => [
            name,
            passed ? "PASS" : "FAIL"
        ])
    );
}

function getSubscriptionReference(subscriptionId) {
    return crypto.createHash("sha256")
        .update(subscriptionId)
        .digest("hex")
        .slice(0, 12);
}

async function renewReconciliationLock(lock) {
    const now = new Date();
    const renewed = await Subscription.findOneAndUpdate(
        {
            _id: lock.documentId,
            therapist: lock.therapistId,
            razorpaySubscriptionId: lock.subscriptionId,
            reconciliationLockToken: lock.token,
            reconciliationLockExpiresAt: { $gt: now }
        },
        {
            $set: {
                reconciliationLockExpiresAt: new Date(
                    now.getTime() + RECONCILIATION_LOCK_DURATION_MS
                )
            }
        },
        {
            returnDocument: "after",
            timestamps: false
        }
    ).select("_id");

    if (!renewed) {
        const error = new Error("Subscription reconciliation lease was lost.");
        error.code = "SUBSCRIPTION_RECONCILIATION_LOCK_LOST";
        throw error;
    }
}

async function releaseReconciliationLock(lock) {
    return Subscription.updateOne(
        {
            _id: lock.documentId,
            therapist: lock.therapistId,
            razorpaySubscriptionId: lock.subscriptionId,
            reconciliationLockToken: lock.token
        },
        {
            $unset: {
                reconciliationLockToken: 1,
                reconciliationLockExpiresAt: 1
            }
        },
        { timestamps: false }
    );
}

const createRazorpaySubscription = async (req, res) => {
    const { tier } = req.body || {};
    if (!["professional", "premium"].includes(tier)) {
        return res.status(400).json({
            message: "Choose the Professional or Premium plan."
        });
    }

    const planId = getConfiguredPlanId(tier);
    if (!planId) {
        return res.status(503).json({
            code: "SUBSCRIPTION_BILLING_NOT_CONFIGURED",
            message: `Razorpay recurring billing is not configured for the ${TIERS[tier].name} plan.`
        });
    }

    try {
        const plan = await razorpay.plans.fetch(planId);
        if (getPlanConfigurationError(plan, tier)) {
            return res.status(503).json({
                code: "SUBSCRIPTION_PLAN_MISMATCH",
                message: "The configured Razorpay plan does not match the selected UNFAZED plan."
            });
        }

        const current = await ensureSubscriptionDocument(req.therapistId);
        const inFlightStatuses = [
            "creating",
            "created",
            "authenticated",
            "pending",
            "active",
            "halted",
            "paused"
        ];
        if (current.razorpayStatus === "creating") {
            return res.status(409).json({
                code: "SUBSCRIPTION_CREATION_IN_PROGRESS",
                message: "A subscription request is already in progress."
            });
        }
        if (
            current.razorpaySubscriptionId &&
            inFlightStatuses.includes(current.razorpayStatus)
        ) {
            if (
                ["created", "authenticated", "pending"].includes(
                    current.razorpayStatus
                ) &&
                current.requestedTier === tier
            ) {
                return res.status(200).json({
                    message: "Existing Razorpay subscription retrieved.",
                    keyId: process.env.RAZORPAY_KEY_ID,
                    subscription: {
                        id: current.razorpaySubscriptionId,
                        status: current.status,
                        tier: current.requestedTier,
                        billingCycle: current.billingCycle,
                        renewalDate: current.renewalDate
                    }
                });
            }
            return res.status(409).json({
                code: "SUBSCRIPTION_ALREADY_EXISTS",
                message: "An existing Razorpay subscription must be completed or cancelled before another can be created."
            });
        }
        if (
            current.paymentProvider !== "razorpay" &&
            current.tier !== "free" &&
            current.status === "active"
        ) {
            return res.status(409).json({
                message: "Your current plan must end before a Razorpay subscription can be started."
            });
        }

        const claimed = await Subscription.findOneAndUpdate(
            {
                _id: current._id,
                razorpayStatus: { $nin: inFlightStatuses },
                $or: [
                    { razorpaySubscriptionId: { $in: [null, ""] } },
                    {
                        razorpayStatus: {
                            $in: ["cancelled", "completed", "creation_failed"]
                        }
                    }
                ]
            },
            {
                $set: {
                    tier: "free",
                    status: "pending",
                    paymentProvider: "razorpay",
                    requestedTier: tier,
                    razorpayPlanId: planId,
                    razorpayStatus: "creating",
                    billingCycle: "monthly",
                    subscriptionCreationRequestedAt: new Date(),
                    endDate: null,
                    renewalDate: null,
                    cancelAtCycleEnd: false,
                    cancelledAt: null
                }
            },
            { returnDocument: "after", runValidators: true }
        );

        if (!claimed) {
            return res.status(409).json({
                code: "SUBSCRIPTION_CREATION_IN_PROGRESS",
                message: "A subscription request is already in progress."
            });
        }

        let created;
        try {
            created = await razorpay.subscriptions.create({
                plan_id: planId,
                total_count: 1200,
                quantity: 1,
                customer_notify: true,
                notes: {
                    therapistId: req.therapistId.toString(),
                    tier
                }
            });
        } catch (error) {
            if (Number(error.statusCode) > 0 && error.statusCode < 500) {
                await Subscription.updateOne(
                    { _id: claimed._id, razorpayStatus: "creating" },
                    {
                        $set: {
                            status: "active",
                            tier: "free",
                            paymentProvider: "none",
                            requestedTier: null,
                            razorpayStatus: "creation_failed"
                        }
                    }
                );
            }
            console.error("Razorpay Subscription Creation Error:", {
                name: error.name,
                statusCode: error.statusCode || "UNKNOWN"
            });
            return res.status(502).json({
                message: "Razorpay could not create the subscription. Check the subscription state before retrying."
            });
        }

        if (!created?.id || created.plan_id !== planId) {
            return res.status(502).json({
                message: "Razorpay returned an incomplete subscription response."
            });
        }

        const saved = await Subscription.findOneAndUpdate(
            { _id: claimed._id, razorpayStatus: "creating" },
            {
                $set: {
                    razorpaySubscriptionId: created.id,
                    razorpayStatus: created.status || "created",
                    status: "pending",
                    currentPeriodStart: providerDate(created.current_start),
                    currentPeriodEnd: providerDate(created.current_end),
                    renewalDate: providerDate(created.current_end)
                }
            },
            { returnDocument: "after", runValidators: true }
        );

        if (!saved) {
            return res.status(409).json({
                message: "Subscription state changed while saving the Razorpay response."
            });
        }

        return res.status(201).json({
            message: "Razorpay subscription created. Complete authorization in Checkout.",
            keyId: process.env.RAZORPAY_KEY_ID,
            subscription: {
                id: created.id,
                status: saved.status,
                tier: saved.requestedTier,
                billingCycle: saved.billingCycle,
                renewalDate: saved.renewalDate
            }
        });
    } catch (error) {
        console.error("Create Razorpay Subscription Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });
        return res.status(500).json({
            message: "Unable to prepare the Razorpay subscription."
        });
    }
};

const verifyRazorpaySubscription = async (req, res) => {
    const {
        razorpay_subscription_id: subscriptionId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature
    } = req.body || {};

    if (!subscriptionId || !paymentId || !signature) {
        return res.status(400).json({
            message: "Valid Razorpay subscription verification details are required."
        });
    }

    let stage = "load_subscription";
    try {
        const subscription = await Subscription.findOne({
            therapist: req.therapistId
        });
        if (
            !subscription ||
            subscription.razorpaySubscriptionId !== subscriptionId
        ) {
            return res.status(404).json({
                message: "Razorpay subscription not found for this therapist."
            });
        }

        stage = "verify_checkout_signature";
        if (!verifySubscriptionSignature(
            subscription.razorpaySubscriptionId,
            paymentId,
            signature
        )) {
            return res.status(400).json({
                message: "Subscription payment signature verification failed."
            });
        }

        stage = "fetch_provider_data";
        const [providerSubscription, payment] = await Promise.all([
            fetchRazorpayResource(
                "subscriptions.fetch",
                () => razorpay.subscriptions.fetch(
                    subscription.razorpaySubscriptionId
                )
            ),
            fetchRazorpayResource(
                "payments.fetch",
                () => razorpay.payments.fetch(paymentId)
            )
        ]);
        stage = "validate_provider_data";
        const tier = subscription.requestedTier || subscription.tier;
        const paymentSubscriptionIdPresent =
            payment.subscription_id !== undefined &&
            payment.subscription_id !== null;
        // Checkout HMAC binds paymentId to the stored subscription if the API omits subscription_id.
        const checks = {
            ...getSubscriptionValidationChecks(
                providerSubscription,
                subscription,
                tier
            ),
            paymentSubscriptionIdMatches:
                !paymentSubscriptionIdPresent ||
                payment.subscription_id === subscription.razorpaySubscriptionId,
            amountMatchesPaise: Object.prototype.hasOwnProperty.call(TIERS, tier) &&
                Number(payment.amount) === TIERS[tier].billing.amountInPaise,
            currencyIsINR: payment.currency === "INR",
            paymentStatusAccepted: ["authorized", "captured"].includes(payment.status)
        };
        if (Object.values(checks).some((passed) => !passed)) {
            console.warn("Razorpay subscription verification checks:", {
                ...Object.fromEntries(
                    Object.entries(checks).map(([name, passed]) => [
                        name,
                        passed ? "PASS" : "FAIL"
                    ])
                ),
                paymentSubscriptionIdPresent
            });
            return res.status(400).json({
                message: "The payment does not match this Razorpay subscription plan."
            });
        }

        upsertBillingHistory(
            subscription,
            payment,
            payment.status === "captured" ? "payment.captured" : "payment.authorized"
        );
        if (payment.status === "captured") {
            subscription.razorpayPaymentId = paymentId;
            subscription.lastPaymentAt =
                providerDate(payment.created_at) || new Date();
        }

        const mappedStatus = applyProviderSubscriptionState(
            subscription,
            providerSubscription,
            tier
        );
        if (!mappedStatus) {
            return res.status(409).json({
                message: "Razorpay has not reached a supported subscription state."
            });
        }
        stage = "save_subscription";
        await subscription.save();

        return res.status(200).json({
            message: mappedStatus === "active"
                ? "Subscription payment verified and plan activated."
                : "Subscription authorization verified; activation is pending Razorpay lifecycle confirmation.",
            activated: mappedStatus === "active",
            subscription
        });
    } catch (error) {
        console.error("Verify Razorpay Subscription Error:", {
            stage,
            ...getSafeRazorpayErrorDetails(error)
        });
        return res.status(500).json({
            message: "Unable to verify the Razorpay subscription."
        });
    }
};

const reconcileRazorpaySubscription = async (req, res) => {
    let stage = "load_local_subscription";
    let subscriptionId;
    let lock;
    let lockReleased = false;
    try {
        const current = await Subscription.findOne({
            therapist: req.therapistId
        }).lean();
        if (
            !current ||
            current.paymentProvider !== "razorpay" ||
            !current.razorpaySubscriptionId
        ) {
            return res.status(409).json({
                message: "There is no existing Razorpay subscription to synchronize."
            });
        }

        subscriptionId = current.razorpaySubscriptionId;
        const lockToken = crypto.randomBytes(32).toString("hex");
        const lockStartedAt = new Date();
        stage = "claim_reconciliation_lock";
        const subscription = await Subscription.findOneAndUpdate(
            {
                _id: current._id,
                therapist: req.therapistId,
                paymentProvider: "razorpay",
                razorpaySubscriptionId: subscriptionId,
                $or: [
                    { reconciliationLockExpiresAt: null },
                    {
                        reconciliationLockExpiresAt: {
                            $lte: lockStartedAt
                        }
                    }
                ]
            },
            {
                $set: {
                    reconciliationLockToken: lockToken,
                    reconciliationLockExpiresAt: new Date(
                        lockStartedAt.getTime() +
                            RECONCILIATION_LOCK_DURATION_MS
                    )
                }
            },
            { returnDocument: "after" }
        ).lean();

        if (!subscription) {
            console.info("Razorpay subscription reconciliation skipped:", {
                event: "subscription.reconcile",
                subscriptionRef: getSubscriptionReference(subscriptionId),
                processingResult: "already_in_progress",
                databaseUpdate: "not_attempted"
            });
            return res.status(409).json({
                code: "SUBSCRIPTION_RECONCILIATION_IN_PROGRESS",
                message: "Subscription synchronization is already in progress. Please retry shortly."
            });
        }

        lock = {
            documentId: subscription._id,
            therapistId: req.therapistId,
            subscriptionId,
            token: lockToken
        };
        const tier = subscription.requestedTier || subscription.tier;
        if (!["professional", "premium"].includes(tier)) {
            return res.status(409).json({
                message: "The stored Razorpay subscription has no valid paid tier."
            });
        }

        stage = "fetch_provider_subscription";
        await renewReconciliationLock(lock);
        const providerSubscription = await fetchRazorpayResource(
            "subscriptions.fetch",
            () => razorpay.subscriptions.fetch(subscriptionId)
        );
        const checks = getSubscriptionValidationChecks(
            providerSubscription,
            subscription,
            tier
        );
        stage = "validate_provider_plan";
        const plan = checks.planIdMatches
            ? await fetchRazorpayResource(
                "plans.fetch",
                async () => {
                    await renewReconciliationLock(lock);
                    return razorpay.plans.fetch(providerSubscription.plan_id);
                }
            )
            : null;
        const expectedBilling = TIERS[tier].billing;
        checks.planAmountMatches = Boolean(
            plan && plan.item?.amount === expectedBilling.amountInPaise
        );
        checks.planCurrencyMatches = Boolean(
            plan && plan.item?.currency === expectedBilling.currency
        );
        checks.planCycleMatches = Boolean(
            plan &&
            plan.period === expectedBilling.cycle &&
            plan.interval === 1
        );
        console.info("Razorpay subscription reconciliation checks:", {
            event: "subscription.reconcile",
            subscriptionRef: getSubscriptionReference(subscriptionId),
            ...getValidationLog(checks)
        });
        if (Object.values(checks).some((passed) => !passed)) {
            return res.status(409).json({
                message: "The existing Razorpay subscription could not be safely matched to this account and plan."
            });
        }

        stage = "fetch_provider_invoices";
        const invoices = await fetchSubscriptionInvoices(
            subscriptionId,
            () => renewReconciliationLock(lock)
        );
        const paidInvoices = invoices.filter((invoice) =>
            invoice.status === "paid"
        );
        const paymentsToRecord = [];
        for (const invoice of paidInvoices) {
            const invoiceChecks = {
                invoiceSubscriptionMatches:
                    invoice.subscription_id === subscriptionId,
                invoiceAmountMatchesPaise:
                    Number(invoice.amount_paid ?? invoice.amount) ===
                        expectedBilling.amountInPaise,
                invoiceCurrencyIsINR: invoice.currency === "INR",
                invoiceHasPaymentId:
                    typeof invoice.payment_id === "string" &&
                    invoice.payment_id.length > 0
            };
            if (Object.values(invoiceChecks).some((passed) => !passed)) {
                console.warn("Razorpay subscription invoice checks:", {
                    event: "subscription.reconcile",
                    subscriptionRef: getSubscriptionReference(subscriptionId),
                    ...getValidationLog(invoiceChecks)
                });
                return res.status(409).json({
                    message: "A Razorpay subscription invoice could not be safely verified."
                });
            }

            stage = "fetch_provider_payment";
            const payment = await fetchRazorpayResource(
                "payments.fetch",
                async () => {
                    await renewReconciliationLock(lock);
                    return razorpay.payments.fetch(invoice.payment_id);
                }
            );
            const paymentChecks = {
                paymentIdMatches:
                    payment.id === invoice.payment_id,
                paymentSubscriptionMatches:
                    !payment.subscription_id ||
                    payment.subscription_id === subscriptionId,
                paymentAmountMatchesPaise:
                    Number(payment.amount) === expectedBilling.amountInPaise,
                paymentCurrencyIsINR: payment.currency === "INR",
                paymentCaptured:
                    payment.status === "captured" || payment.captured === true
            };
            if (Object.values(paymentChecks).some((passed) => !passed)) {
                console.warn("Razorpay subscription payment checks:", {
                    event: "subscription.reconcile",
                    subscriptionRef: getSubscriptionReference(subscriptionId),
                    ...getValidationLog(paymentChecks)
                });
                return res.status(409).json({
                    message: "A Razorpay subscription payment could not be safely verified."
                });
            }
            paymentsToRecord.push({
                ...payment,
                created_at: payment.created_at || invoice.paid_at,
                status: "captured",
                captured: true
            });
        }

        paymentsToRecord.sort(
            (left, right) =>
                Number(left.created_at || 0) - Number(right.created_at || 0)
        );
        const alreadyCaptured = subscription.billingHistory.some((entry) =>
            entry.status === "captured" &&
            entry.amount === expectedBilling.amountInPaise &&
            entry.currency === expectedBilling.currency
        );
        if (
            providerSubscription.status === "active" &&
            paymentsToRecord.length === 0 &&
            !alreadyCaptured
        ) {
            return res.status(409).json({
                message: "Razorpay reports an active subscription but no matching captured payment was found."
            });
        }

        for (const payment of paymentsToRecord) {
            upsertBillingHistory(
                subscription,
                payment,
                "subscription.reconciled"
            );
            subscription.razorpayPaymentId = payment.id;
            subscription.lastPaymentAt =
                providerDate(payment.created_at) || new Date();
        }
        applyProviderSubscriptionState(
            subscription,
            providerSubscription,
            tier
        );

        stage = "persist_local_subscription";
        await renewReconciliationLock(lock);
        const fieldsToPersist = [
            "tier",
            "status",
            "startDate",
            "endDate",
            "renewalDate",
            "paymentProvider",
            "razorpayStatus",
            "razorpayPaymentId",
            "requestedTier",
            "billingHistory",
            "currentPeriodStart",
            "currentPeriodEnd",
            "cancelAtCycleEnd",
            "cancelledAt",
            "lastPaymentAt"
        ];
        const stateUpdate = Object.fromEntries(
            fieldsToPersist
                .filter((field) => subscription[field] !== undefined)
                .map((field) => [field, subscription[field]])
        );
        const saved = await Subscription.findOneAndUpdate(
            {
                _id: subscription._id,
                therapist: req.therapistId,
                paymentProvider: "razorpay",
                razorpaySubscriptionId: subscriptionId,
                reconciliationLockToken: lock.token,
                reconciliationLockExpiresAt: { $gt: new Date() },
                __v: subscription.__v,
                updatedAt: subscription.updatedAt
            },
            {
                $set: stateUpdate,
                $unset: {
                    reconciliationLockToken: 1,
                    reconciliationLockExpiresAt: 1
                },
                $inc: { __v: 1 }
            },
            { returnDocument: "after", runValidators: true }
        ).lean();
        if (!saved) {
            console.warn("Razorpay subscription reconciliation conflict:", {
                event: "subscription.reconcile",
                subscriptionRef: getSubscriptionReference(subscriptionId),
                processingResult: "state_changed_during_sync",
                databaseUpdate: "not_applied"
            });
            return res.status(409).json({
                message: "The subscription changed while synchronization was in progress. Refresh and retry."
            });
        }
        lockReleased = true;
        console.info("Razorpay subscription reconciliation completed:", {
            event: "subscription.reconcile",
            subscriptionRef: getSubscriptionReference(subscriptionId),
            processingResult: "synchronized",
            databaseUpdate: "saved",
            paymentCount: paymentsToRecord.length
        });
        return res.status(200).json({
            message: "Existing Razorpay subscription synchronized.",
            synchronized: true
        });
    } catch (error) {
        if (error.code === "SUBSCRIPTION_RECONCILIATION_LOCK_LOST") {
            console.warn("Razorpay subscription reconciliation stopped:", {
                event: "subscription.reconcile",
                subscriptionRef: subscriptionId
                    ? getSubscriptionReference(subscriptionId)
                    : null,
                stage,
                processingResult: "lease_lost",
                databaseUpdate: "not_applied"
            });
            return res.status(409).json({
                message: "Subscription synchronization lost its lock. Refresh and retry."
            });
        }
        console.error("Razorpay subscription reconciliation failed:", {
            event: "subscription.reconcile",
            subscriptionRef: subscriptionId
                ? getSubscriptionReference(subscriptionId)
                : null,
            stage,
            ...getSafeRazorpayErrorDetails(error)
        });
        return res.status(500).json({
            message: "Unable to synchronize the existing Razorpay subscription."
        });
    } finally {
        if (lock && !lockReleased) {
            try {
                const released = await releaseReconciliationLock(lock);
                if (!released.acknowledged) {
                    console.error("Razorpay subscription reconciliation lock release was not acknowledged:", {
                        event: "subscription.reconcile",
                        subscriptionRef: getSubscriptionReference(subscriptionId)
                    });
                }
            } catch (error) {
                console.error("Razorpay subscription reconciliation lock release failed:", {
                    event: "subscription.reconcile",
                    subscriptionRef: getSubscriptionReference(subscriptionId),
                    ...getSafeRazorpayErrorDetails(error)
                });
            }
        }
    }
};

const getMySubscription = async (req, res) => {
    try {
        const subscription = await Subscription.findOne({
            therapist: req.therapistId
        })
            .select("+reconciliationLockExpiresAt")
            .lean();
        const now = new Date();
        const synchronizationInProgress = Boolean(
            subscription?.reconciliationLockExpiresAt &&
            new Date(subscription.reconciliationLockExpiresAt) > now
        );
        if (subscription) {
            delete subscription.reconciliationLockExpiresAt;
        }
        const effectiveTier = resolveEffectiveTier(subscription);
        let effectiveStatus = subscription?.status || "active";
        if (
            subscription &&
            subscription.status !== "cancelled" &&
            (subscription.status === "trial" &&
                (!subscription.trialEndDate ||
                    new Date(subscription.trialEndDate) <= now) ||
                subscription.endDate && new Date(subscription.endDate) <= now)
        ) {
            effectiveStatus = "expired";
        }

        return res.status(200).json({
            subscription,
            effectiveStatus,
            synchronizationInProgress,
            effectiveTier: {
                id: effectiveTier.id,
                name: effectiveTier.name,
                description: effectiveTier.description,
                limits: effectiveTier.limits
            }
        });
    } catch (error) {
        console.error("Get Subscription Error:", error);
        return res.status(500).json({
            message: "Unable to fetch subscription"
        });
    }
};

const getAvailableTiers = (req, res) =>
    res.status(200).json({
        tiers: getPublicTiers().map((tier) => ({
            ...tier,
            billingConfigured: tier.id === "free" ||
                Boolean(getConfiguredPlanId(tier.id))
        }))
    });

const getSubscriptionUsage = async (req, res) => {
    try {
        const usage = await getUsage(req.therapistId);
        return res.status(200).json({ usage });
    } catch (error) {
        console.error("Get Subscription Usage Error:", error);
        return res.status(500).json({
            message: "Unable to fetch subscription usage"
        });
    }
};

const getSubscriptionFeatures = async (req, res) => {
    try {
        const features = await getAvailableFeatures(req.therapistId);
        return res.status(200).json({ features });
    } catch (error) {
        console.error("Get Subscription Features Error:", error);
        return res.status(500).json({
            message: "Unable to fetch subscription features"
        });
    }
};

const getBasicFinancialSummary = async (req, res) => {
    try {
        const purchases = await ClientPackagePurchase.find({
            therapist: req.therapistId
        })
            .select("status packageSnapshot.price amountRefunded")
            .lean();

        const paid = purchases.filter((purchase) => purchase.status === "paid");
        const totalRevenue = paid.reduce(
            (total, purchase) =>
                total +
                Math.max(
                    0,
                    (Number(purchase.packageSnapshot?.price) || 0) -
                        (Number(purchase.amountRefunded) || 0) / 100
                ),
            0
        );

        return res.status(200).json({
            summary: {
                totalRevenue,
                successfulPayments: paid.length,
                totalPurchases: purchases.length
            }
        });
    } catch (error) {
        console.error("Get Basic Financial Summary Error:", error);
        return res.status(500).json({
            message: "Unable to fetch basic financial summary"
        });
    }
};

const cancelSubscription = async (req, res) => {
    try {
        const subscription = await getCurrentSubscription(req.therapistId);
        const effectiveTier = resolveEffectiveTier(subscription);

        if (!subscription || (
            effectiveTier.id === "free" &&
            !subscription.razorpaySubscriptionId
        )) {
            return res.status(409).json({
                message: "There is no paid subscription to cancel."
            });
        }

        if (subscription.paymentProvider === "razorpay") {
            if (!subscription.razorpaySubscriptionId) {
                return res.status(409).json({
                    message: "Razorpay subscription details are unavailable."
                });
            }

            const cancelAtCycleEnd = subscription.razorpayStatus === "active";
            const providerSubscription = await razorpay.subscriptions.cancel(
                subscription.razorpaySubscriptionId,
                cancelAtCycleEnd
            );
            const providerStatus = providerSubscription.status;
            const mappedStatus = getAppStatus(providerStatus);
            const values = {
                razorpayStatus: providerStatus,
                cancelAtCycleEnd:
                    providerSubscription.cancel_at_cycle_end === true ||
                    providerSubscription.cancel_at_cycle_end === 1 ||
                    cancelAtCycleEnd,
                currentPeriodEnd:
                    providerDate(providerSubscription.current_end) ||
                    subscription.currentPeriodEnd,
                renewalDate:
                    providerDate(providerSubscription.current_end) ||
                    subscription.renewalDate
            };

            if (mappedStatus === "cancelled") {
                values.status = "cancelled";
                values.tier = "free";
                values.endDate =
                    providerDate(providerSubscription.ended_at) ||
                    new Date();
                values.cancelledAt = values.endDate;
                values.cancelAtCycleEnd = false;
                values.renewalDate = null;
            } else if (mappedStatus) {
                values.status = mappedStatus;
                if (mappedStatus !== "active") values.tier = "free";
            }

            const updated = await Subscription.findOneAndUpdate(
                { _id: subscription._id },
                { $set: values },
                { returnDocument: "after", runValidators: true }
            ).lean();

            return res.status(200).json({
                message: values.cancelAtCycleEnd
                    ? "Cancellation is scheduled for the end of the current billing period."
                    : "Razorpay subscription cancellation was requested.",
                subscription: updated
            });
        }

        const cancelled = await Subscription.findOneAndUpdate(
            { therapist: req.therapistId },
            {
                $set: {
                    status: "cancelled",
                    endDate: new Date(),
                    renewalDate: null
                }
            },
            { returnDocument: "after", runValidators: true }
        ).lean();

        return res.status(200).json({
            message: "Subscription cancelled. Your account now uses the Free tier.",
            subscription: cancelled
        });
    } catch (error) {
        console.error("Cancel Subscription Error:", error);
        return res.status(500).json({
            message: "Unable to cancel subscription"
        });
    }
};

const changeTierInTestMode = async (req, res) => {
    const configuredKey = process.env.SUBSCRIPTION_TEST_KEY;
    const providedKey = req.get("x-unfazed-subscription-test-key");

    if (
        !["development", "test"].includes(process.env.NODE_ENV) ||
        process.env.ENABLE_TEST_SUBSCRIPTION_CHANGES !== "true" ||
        !configuredKey ||
        typeof providedKey !== "string"
    ) {
        return res.status(403).json({
            message: "Test subscription management is disabled."
        });
    }

    const configured = Buffer.from(configuredKey);
    const provided = Buffer.from(providedKey);
    if (
        configured.length !== provided.length ||
        !crypto.timingSafeEqual(configured, provided)
    ) {
        return res.status(403).json({
            message: "Test subscription management is disabled."
        });
    }

    const { tier } = req.body || {};
    if (!Object.prototype.hasOwnProperty.call(TIERS, tier)) {
        return res.status(400).json({
            message: "A valid subscription tier is required."
        });
    }

    try {
        const existingSubscription = await Subscription.findOne({
            therapist: req.therapistId
        }).lean();
        if (
            existingSubscription?.paymentProvider === "razorpay" &&
            existingSubscription.razorpaySubscriptionId
        ) {
            return res.status(409).json({
                message: "Test tier changes cannot override a Razorpay subscription."
            });
        }

        const now = new Date();
        const subscription = await Subscription.findOneAndUpdate(
            { therapist: req.therapistId },
            {
                $set: {
                    tier,
                    status: "active",
                    startDate: now,
                    endDate: null,
                    trialEndDate: null,
                    billingCycle: "none",
                    renewalDate: null
                }
            },
            {
                returnDocument: "after",
                upsert: true,
                runValidators: true,
                setDefaultsOnInsert: true
            }
        ).lean();

        return res.status(200).json({
            message: "Test subscription tier updated. This does not represent a payment.",
            subscription
        });
    } catch (error) {
        console.error("Test Subscription Tier Change Error:", error);
        return res.status(500).json({
            message: "Unable to change test subscription tier"
        });
    }
};

module.exports = {
    createRazorpaySubscription,
    verifyRazorpaySubscription,
    reconcileRazorpaySubscription,
    getMySubscription,
    getAvailableTiers,
    getSubscriptionUsage,
    getSubscriptionFeatures,
    getBasicFinancialSummary,
    cancelSubscription,
    changeTierInTestMode
};
