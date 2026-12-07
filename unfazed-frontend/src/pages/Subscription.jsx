import { useEffect, useState } from "react";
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
    getBasicFinancialSummary,
    getSubscription,
    getSubscriptionTiers,
    getSubscriptionUsage
} from "../services/subscriptionService";

function formatDate(value) {
    if (!value) return "Not scheduled";
    return new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function Subscription() {
    const [subscription, setSubscription] = useState(null);
    const [tiers, setTiers] = useState([]);
    const [usage, setUsage] = useState(null);
    const [summary, setSummary] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const load = async () => {
        try {
            const [current, availableTiers, currentUsage, basicSummary] =
                await Promise.all([
                    getSubscription(),
                    getSubscriptionTiers(),
                    getSubscriptionUsage(),
                    getBasicFinancialSummary()
                ]);
            setError("");
            setSubscription(current);
            setTiers(availableTiers.tiers);
            setUsage(currentUsage.usage);
            setSummary(basicSummary.summary);
        } catch (loadError) {
            setError(loadError.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        // This effect initializes state from asynchronous API results.
        // oxlint-disable-next-line react/set-state-in-effect
        load();
    }, []);

    const handleCancel = async () => {
        if (!window.confirm("Cancel this subscription and move to Free?")) return;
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

    if (loading) {
        return <main className="subscription-page">Loading subscription...</main>;
    }

    const effectiveTier = subscription?.effectiveTier;
    const activeLimit = usage?.activeClientLimit;
    const usagePercent = activeLimit === null
        ? 0
        : Math.min(100, ((usage?.activeClients || 0) / (activeLimit || 1)) * 100);
    const isPaid = Boolean(effectiveTier && effectiveTier.id !== "free");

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
                    Recurring SaaS billing is not configured yet, so upgrades are not available in this interface.
                </div>
            )}

            <section className="subscription-plans-section">
                <div className="subscription-section-heading">
                    <div>
                        <p className="subscription-eyebrow">CHOOSE YOUR CAPACITY</p>
                        <h2>Plans for your practice</h2>
                    </div>
                    <p>Plan upgrades are shown for comparison; no payment is taken here.</p>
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
                                ) : (
                                    <button className="subscription-plan-action" disabled>
                                        Billing setup required
                                    </button>
                                )}
                            </article>
                        );
                    })}
                </div>
                <p className="subscription-billing-note">
                    SaaS recurring billing is not integrated. Tier changes in this environment do not represent verified payments.
                </p>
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

            {isPaid && (
                <button
                    className="subscription-cancel-button"
                    onClick={handleCancel}
                    disabled={busy}
                >
                    {busy ? "Cancelling..." : "Cancel subscription"}
                </button>
            )}
        </main>
    );
}

export default Subscription;
