const Client = require("../models/Client");
const Subscription = require("../models/Subscription");
const {
    FEATURE_DEFINITIONS,
    TIERS,
    getTierFeatureKeys,
    getFeatureMinimumTier
} = require("../config/subscriptionTiers");

const FREE_TIER_ID = "free";

async function getCurrentSubscription(therapistId) {
    return Subscription.findOne({ therapist: therapistId }).lean();
}

function resolveEffectiveTier(subscription, now = new Date()) {
    if (
        !subscription ||
        !Object.prototype.hasOwnProperty.call(TIERS, subscription.tier)
    ) return TIERS[FREE_TIER_ID];

    if (
        subscription.status === "expired" ||
        subscription.status === "cancelled" ||
        subscription.status === "pending" ||
        subscription.status === "halted" ||
        subscription.status === "paused" ||
        subscription.status === "completed" ||
        !["active", "trial"].includes(subscription.status) ||
        (subscription.endDate && new Date(subscription.endDate) <= now) ||
        (subscription.status === "trial" &&
            (!subscription.trialEndDate ||
                new Date(subscription.trialEndDate) <= now))
    ) {
        return TIERS[FREE_TIER_ID];
    }

    return TIERS[subscription.tier];
}

async function getEntitlementContext(therapistId) {
    const subscription = await getCurrentSubscription(therapistId);
    const effectiveTier = resolveEffectiveTier(subscription);
    const featureKeys = getTierFeatureKeys(effectiveTier.id);

    return {
        subscription,
        effectiveTier,
        featureKeys
    };
}

async function canAccess(therapistId, featureKey) {
    const { featureKeys } = await getEntitlementContext(therapistId);
    return featureKeys.includes(featureKey);
}

async function getUsage(therapistId) {
    const [context, activeClients] = await Promise.all([
        getEntitlementContext(therapistId),
        Client.countDocuments({
            therapist: therapistId,
            status: "active"
        })
    ]);

    const limit = context.effectiveTier.limits.activeClients;
    return {
        activeClients,
        activeClientLimit: limit,
        remainingActiveClients: limit === null
            ? null
            : Math.max(0, limit - activeClients),
        activeClientLimitReached: limit !== null && activeClients >= limit
    };
}

async function getAvailableFeatures(therapistId) {
    const { effectiveTier, featureKeys } =
        await getEntitlementContext(therapistId);

    return Object.entries(FEATURE_DEFINITIONS).map(([key, feature]) => ({
        key,
        ...feature,
        available: featureKeys.includes(key),
        minimumTier: getFeatureMinimumTier(key),
        currentTier: effectiveTier.id
    }));
}

async function ensureSubscriptionUsageCounter(therapistId) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
        let subscription = await Subscription.findOne({
            therapist: therapistId
        }).lean();

        if (!subscription) {
            const activeClientCount = await Client.countDocuments({
                therapist: therapistId,
                status: "active"
            });
            try {
                subscription = await Subscription.create({
                    therapist: therapistId,
                    tier: FREE_TIER_ID,
                    status: "active",
                    startDate: new Date(),
                    billingCycle: "none",
                    activeClientCount
                });
            } catch (error) {
                if (error.code !== 11000) throw error;
                continue;
            }
            return subscription.toObject();
        }

        if (typeof subscription.activeClientCount === "number") {
            return subscription;
        }

        const activeClientCount = await Client.countDocuments({
            therapist: therapistId,
            status: "active"
        });
        const initialized = await Subscription.updateOne(
            {
                _id: subscription._id,
                $or: [
                    { activeClientCount: null },
                    { activeClientCount: { $exists: false } }
                ]
            },
            { $set: { activeClientCount } }
        );
        if (initialized.modifiedCount) continue;
    }

    throw new Error("Unable to initialize subscription client usage");
}

async function reserveActiveClientSlot(therapistId) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
        const subscription = await ensureSubscriptionUsageCounter(therapistId);
        const effectiveTier = resolveEffectiveTier(subscription);
        const limit = effectiveTier.limits.activeClients;
        const query = {
            _id: subscription._id,
            therapist: therapistId,
            tier: subscription.tier,
            status: subscription.status,
            activeClientCount: limit === null
                ? { $gte: 0 }
                : { $lt: limit }
        };
        const reserved = await Subscription.findOneAndUpdate(
            query,
            { $inc: { activeClientCount: 1 } },
            { returnDocument: "after" }
        ).lean();
        if (reserved) return true;
    }
    return false;
}

async function releaseActiveClientSlot(therapistId) {
    await Subscription.updateOne(
        {
            therapist: therapistId,
            activeClientCount: { $gt: 0 }
        },
        { $inc: { activeClientCount: -1 } }
    );
}

module.exports = {
    canAccess,
    getCurrentSubscription,
    resolveEffectiveTier,
    getEntitlementContext,
    getUsage,
    getAvailableFeatures,
    reserveActiveClientSlot,
    releaseActiveClientSlot
};
