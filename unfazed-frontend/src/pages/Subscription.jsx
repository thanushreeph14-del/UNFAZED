import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowLeft,
    Check,
    CreditCard,
    Crown,
    ShieldCheck,
    Users
} from "lucide-react";
import {
    cancelSubscription,
    createRazorpaySubscription,
    getBasicFinancialSummary,
    getSubscription,
    getSubscriptionTiers,
    getSubscriptionUsage,
    reconcileRazorpaySubscription,
    verifyRazorpaySubscription
} from "../services/subscriptionService";

function loadRazorpayScript() {
    return new Promise((resolve) => {
        if (window.Razorpay) {
            resolve(true);
            return;
        }
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
    });
}

function formatDate(value) {
    if (!value) return "Not scheduled";
    return new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function needsSubscriptionReconciliation(current) {
    const subscription = current?.subscription;
    if (
        subscription?.paymentProvider !== "razorpay" ||
        !subscription?.razorpaySubscriptionId
    ) {
        return false;
    }

    const localStatusByProviderStatus = {
        active: "active",
        authenticated: "pending",
        created: "pending",
        pending: "pending",
        halted: "halted",
        paused: "paused",
        cancelled: "cancelled",
        completed: "completed",
        expired: "expired"
    };
    const expectedLocalStatus =
        localStatusByProviderStatus[subscription.razorpayStatus];

    if (
        !expectedLocalStatus ||
        subscription.status !== expectedLocalStatus
    ) {
        return true;
    }
    if (["created", "authenticated", "pending"].includes(
        subscription.razorpayStatus
    )) {
        return true;
    }
    if (subscription.razorpayStatus === "active") {
        const renewalTime = subscription.renewalDate
            ? new Date(subscription.renewalDate).getTime()
            : 0;
        const hasCapturedPayment = subscription.billingHistory?.some(
            (entry) => entry.status === "captured"
        );
        return (
            current.effectiveStatus !== "active" ||
            !Number.isFinite(renewalTime) ||
            renewalTime <= Date.now() ||
            !hasCapturedPayment
        );
    }

    return false;
}

function isReconciliationInProgress(error) {
    return error.status === 409 && (
        error.code === "SUBSCRIPTION_RECONCILIATION_IN_PROGRESS" ||
        error.message.includes("already in progress")
    );
}

function Subscription() {
    const [subscription, setSubscription] = useState(null);
    const [tiers, setTiers] = useState([]);
    const [usage, setUsage] = useState(null);
    const [summary, setSummary] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [busyTier, setBusyTier] = useState("");
    const [error, setError] = useState("");
    const [syncError, setSyncError] = useState("");
    const [syncing, setSyncing] = useState(false);
    const [message, setMessage] = useState("");
    const loadPromiseRef = useRef(null);
    const initialLoadStartedRef = useRef(false);
    const automaticReconciliationAttemptedRef = useRef(false);
    const mountedRef = useRef(false);

    const load = async ({ forceSync = false } = {}) => {
        if (loadPromiseRef.current) return loadPromiseRef.current;

        const request = (async () => {
            setLoading(true);
            setError("");
            setSyncError("");
            try {
                let current = await getSubscription();
                const hasRazorpaySubscription = Boolean(
                    current.subscription?.paymentProvider === "razorpay" &&
                    current.subscription?.razorpaySubscriptionId
                );
                const shouldSynchronize =
                    hasRazorpaySubscription &&
                    (
                        forceSync ||
                        (
                            !automaticReconciliationAttemptedRef.current &&
                            needsSubscriptionReconciliation(current)
                        )
                    );
                if (shouldSynchronize && !forceSync) {
                    automaticReconciliationAttemptedRef.current = true;
                }

                if (
                    hasRazorpaySubscription &&
                    current.synchronizationInProgress
                ) {
                    setSyncing(true);
                    while (
                        current.synchronizationInProgress &&
                        mountedRef.current
                    ) {
                        await new Promise((resolve) =>
                            window.setTimeout(resolve, 1000)
                        );
                        current = await getSubscription();
                    }
                } else if (shouldSynchronize) {
                    setSyncing(true);
                    try {
                        await reconcileRazorpaySubscription();
                        current = await getSubscription();
                    } catch (reconciliationError) {
                        if (isReconciliationInProgress(reconciliationError)) {
                            while (mountedRef.current) {
                                current = await getSubscription();
                                if (!current.synchronizationInProgress) break;
                                await new Promise((resolve) =>
                                    window.setTimeout(resolve, 1000)
                                );
                            }
                        } else {
                            setSyncError(reconciliationError.message);
                            setError(
                                `Unable to synchronize your Razorpay subscription: ${reconciliationError.message}`
                            );
                        }
                    }
                }

                const [availableTiers, currentUsage, basicSummary] =
                    await Promise.all([
                        getSubscriptionTiers(),
                        getSubscriptionUsage(),
                        getBasicFinancialSummary()
                    ]);
                setSubscription(current);
                setTiers(availableTiers.tiers);
                setUsage(currentUsage.usage);
                setSummary(basicSummary.summary);
            } catch (loadError) {
                setError(loadError.message);
            } finally {
                setSyncing(false);
                setLoading(false);
            }
        })();
        loadPromiseRef.current = request;
        try {
            await request;
        } finally {
            if (loadPromiseRef.current === request) {
                loadPromiseRef.current = null;
            }
        }
    };

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        if (initialLoadStartedRef.current) return;
        initialLoadStartedRef.current = true;
        load();
    }, []);

    const handleCancel = async () => {
        if (!window.confirm("Cancel this Razorpay subscription?")) return;
        try {
            setBusy(true);
            setError("");
            const result = await cancelSubscription();
            setMessage(result.message);
            setLoading(true);
            await load();
        } catch (cancelError) {
            setError(cancelError.message);
        } finally {
            setBusy(false);
        }
    };

    const handleSubscribe = async (tier) => {
        try {
            setBusyTier(tier.id);
            setError("");
            setMessage("");
            const scriptLoaded = await loadRazorpayScript();
            if (!scriptLoaded) {
                throw new Error("Unable to load Razorpay Checkout.");
            }

            const result = await createRazorpaySubscription(tier.id);
            const subscriptionId = result.subscription?.id;
            if (!subscriptionId || !result.keyId) {
                throw new Error("Razorpay subscription details were not returned.");
            }

            const checkout = new window.Razorpay({
                key: result.keyId,
                subscription_id: subscriptionId,
                name: "UNFAZED",
                description: `${tier.name} monthly subscription`,
                theme: { color: "#d6ad63" },
                modal: {
                    ondismiss: () => setBusyTier("")
                },
                handler: async (payment) => {
                    try {
                        const verification = await verifyRazorpaySubscription({
                            razorpay_subscription_id:
                                payment.razorpay_subscription_id,
                            razorpay_payment_id: payment.razorpay_payment_id,
                            razorpay_signature: payment.razorpay_signature
                        });
                        setMessage(verification.message);
                        setLoading(true);
                        await load();
                    } catch (verificationError) {
                        setError(verificationError.message);
                    } finally {
                        setBusyTier("");
                    }
                }
            });
            checkout.on("payment.failed", (payment) => {
                setError(
                    payment.error?.description ||
                    "Subscription authorization failed. You can retry from this page."
                );
                setBusyTier("");
            });
            checkout.open();
        } catch (subscribeError) {
            setError(subscribeError.message);
            setBusyTier("");
        }
    };

    if (loading) {
        return (
            <main className="subscription-page">
                <p className="subscription-loading-status" role="status">
                    {syncing
                        ? "Synchronizing your Razorpay subscription..."
                        : "Loading subscription..."}
                </p>
            </main>
        );
    }

    const effectiveTier = subscription?.effectiveTier;
    const activeLimit = usage?.activeClientLimit;
    const usagePercent = activeLimit === null
        ? 0
        : Math.min(100, ((usage?.activeClients || 0) / (activeLimit || 1)) * 100);
    const isPaid = Boolean(effectiveTier && effectiveTier.id !== "free");
    const currentSubscription = subscription?.subscription;
    const hasExistingRazorpaySubscription = Boolean(
        currentSubscription?.paymentProvider === "razorpay" &&
        currentSubscription?.razorpaySubscriptionId
    );
    const canCancel = Boolean(
        currentSubscription?.razorpaySubscriptionId ||
        isPaid
    );

    return (
        <main className="subscription-page">
            <Link to="/dashboard" className="subscription-back-link">
                <ArrowLeft size={17} /> Dashboard
            </Link>

            <header className="subscription-header">
                <div>
                    <p className="subscription-eyebrow">PRACTICE MEMBERSHIP</p>
                    <h1>Subscription &amp; Plans</h1>
                    <p>Manage your plan, feature access, and active-client usage.</p>
                </div>
                <div className="subscription-current-badge">
                    <ShieldCheck size={19} />
                    Current plan: {effectiveTier?.name || "Free"}
                </div>
            </header>

            {error && <div className="subscription-alert error">{error}</div>}
            {message && <div className="subscription-alert success">{message}</div>}

            <section className="subscription-overview-grid">
                <article className="subscription-overview-card">
                    <div className="subscription-overview-icon"><Crown size={20} /></div>
                    <span>Plan status</span>
                    <strong>{subscription?.effectiveStatus || subscription?.subscription?.status || "active"}</strong>
                    <small>
                        {isPaid
                            ? `${subscription?.subscription?.billingCycle || "Billing"} cycle`
                            : "Core practice tools are available"}
                    </small>
                </article>
                <article className="subscription-overview-card">
                    <div className="subscription-overview-icon"><Users size={20} /></div>
                    <span>Active clients</span>
                    <strong>
                        {usage?.activeClients || 0} / {activeLimit === null ? "Unlimited" : activeLimit}
                    </strong>
                    <div className="subscription-usage-track" aria-label="Active client usage">
                        <span style={{ width: `${usagePercent}%` }} />
                    </div>
                    <small>
                        {activeLimit === null
                            ? "No active-client cap"
                            : `${usage?.remainingActiveClients || 0} remaining on this plan`}
                    </small>
                </article>
                <article className="subscription-overview-card">
                    <div className="subscription-overview-icon"><CreditCard size={20} /></div>
                    <span>Renewal / end date</span>
                    <strong>{formatDate(subscription?.subscription?.renewalDate || subscription?.subscription?.endDate)}</strong>
                    <small>
                        {subscription?.subscription?.trialEndDate
                            ? `Trial ends ${formatDate(subscription.subscription.trialEndDate)}`
                            : "No renewal date configured"}
                    </small>
                </article>
            </section>

            {usage?.activeClientLimitReached && (
                <div className="subscription-upgrade-prompt">
                    You have reached the {effectiveTier?.name} active-client limit. Higher tiers allow more active clients.
                    Choose a higher plan below to increase your client limit.
                </div>
            )}

            <section className="subscription-plans-section">
                <div className="subscription-section-heading">
                    <div>
                        <p className="subscription-eyebrow">CHOOSE YOUR CAPACITY</p>
                        <h2>Plans for your practice</h2>
                    </div>
                    <p>Professional and Premium use recurring Razorpay billing.</p>
                </div>

                <div className="subscription-plan-grid">
                    {tiers.map((tier) => {
                        const current = tier.id === effectiveTier?.id;
                        const cap = tier.limits.activeClients;
                        return (
                            <article
                                className={`subscription-plan-card ${current ? "current" : ""}`}
                                key={tier.id}
                            >
                                {current && <span className="subscription-plan-current">CURRENT PLAN</span>}
                                <h3>{tier.name}</h3>
                                <p className="subscription-plan-description">{tier.description}</p>
                                <div className="subscription-plan-price">
                                    {tier.billing?.amount === 0
                                        ? "Free"
                                        : `₹${Number(tier.billing?.amount || 0).toLocaleString("en-IN")} / ${tier.billing?.cycle || "month"}`}
                                </div>
                                <div className="subscription-plan-cap">
                                    {cap === null ? "Unlimited" : `Up to ${cap}`} active clients
                                </div>
                                <ul>
                                    {tier.features.map((feature) => (
                                        <li key={feature.key}>
                                            <Check size={16} />
                                            <span>{feature.label}</span>
                                        </li>
                                    ))}
                                </ul>
                                {current ? (
                                    <button className="subscription-plan-action current" disabled>
                                        Current plan
                                    </button>
                                ) : syncError && hasExistingRazorpaySubscription ? (
                                    <button
                                        className="subscription-plan-action"
                                        onClick={() => load({ forceSync: true })}
                                        disabled={Boolean(busyTier || busy)}
                                    >
                                        Retry subscription sync
                                    </button>
                                ) : tier.id !== "free" && tier.billingConfigured ? (
                                    <button
                                        className="subscription-plan-action"
                                        onClick={() => handleSubscribe(tier)}
                                        disabled={Boolean(busyTier || busy)}
                                    >
                                        {busyTier === tier.id
                                            ? "Opening secure checkout..."
                                            : currentSubscription?.requestedTier === tier.id &&
                                                ["created", "authenticated", "pending"].includes(
                                                    currentSubscription?.razorpayStatus
                                                )
                                                ? "Continue payment"
                                                : `Choose ${tier.name}`}
                                    </button>
                                ) : (
                                    <button className="subscription-plan-action" disabled>
                                        {tier.id === "free"
                                            ? "Included plan"
                                            : "Razorpay plan setup required"}
                                    </button>
                                )}
                            </article>
                        );
                    })}
                </div>
                <p className="subscription-billing-note">
                    A paid plan activates only after Razorpay confirms its subscription lifecycle. Billing is collected by UNFAZED's Razorpay merchant account; therapist bank settlement is not configured by this integration.
                </p>
            </section>

            <section className="subscription-summary-card">
                <div>
                    <p className="subscription-eyebrow">SUBSCRIPTION PAYMENTS</p>
                    <h2>Renewal history</h2>
                    <p>Payments below are for your UNFAZED plan, separate from client package sales.</p>
                </div>
                {currentSubscription?.billingHistory?.length ? (
                    <div className="subscription-payment-history">
                        {currentSubscription.billingHistory.slice().reverse().map((entry, index) => (
                            <div
                                className="subscription-payment-history-row"
                                key={`${entry.paymentId || entry.eventName}-${index}`}
                            >
                                <span>{formatDate(entry.occurredAt)}</span>
                                <strong>{entry.status}</strong>
                                <span>
                                    {entry.amount === null || entry.amount === undefined
                                        ? "Amount pending"
                                        : `₹${(entry.amount / 100).toLocaleString("en-IN")}`}
                                </span>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p>No subscription payments recorded yet.</p>
                )}
            </section>

            <section className="subscription-summary-card">
                <div>
                    <p className="subscription-eyebrow">BASIC FINANCIAL SUMMARY</p>
                    <h2>Therapy package payments</h2>
                    <p>This summary is for your clients' therapy-package purchases, not your UNFAZED subscription.</p>
                </div>
                <div className="subscription-summary-values">
                    <div><span>Revenue</span><strong>₹{(summary?.totalRevenue || 0).toLocaleString("en-IN")}</strong></div>
                    <div><span>Paid purchases</span><strong>{summary?.successfulPayments || 0}</strong></div>
                    <div><span>All purchases</span><strong>{summary?.totalPurchases || 0}</strong></div>
                </div>
            </section>

            {canCancel && !currentSubscription?.cancelAtCycleEnd && (
                <button
                    className="subscription-cancel-button"
                    onClick={handleCancel}
                    disabled={busy}
                >
                    {busy ? "Cancelling..." : "Cancel subscription"}
                </button>
            )}
            {currentSubscription?.cancelAtCycleEnd && (
                <p className="subscription-billing-note">
                    Cancellation is scheduled for {formatDate(currentSubscription.renewalDate)}. Your current paid period remains active until then.
                </p>
            )}
        </main>
    );
}

export default Subscription;
