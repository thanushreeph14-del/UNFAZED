const crypto = require("crypto");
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

const getMySubscription = async (req, res) => {
    try {
        const subscription = await getCurrentSubscription(req.therapistId);
        const effectiveTier = resolveEffectiveTier(subscription);
        const now = new Date();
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
    res.status(200).json({ tiers: getPublicTiers() });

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

        if (!subscription || effectiveTier.id === "free") {
            return res.status(409).json({
                message: "There is no paid subscription to cancel."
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
            { new: true, runValidators: true }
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
                new: true,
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
    getMySubscription,
    getAvailableTiers,
    getSubscriptionUsage,
    getSubscriptionFeatures,
    getBasicFinancialSummary,
    cancelSubscription,
    changeTierInTestMode
};
