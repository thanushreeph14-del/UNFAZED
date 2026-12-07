const {
    FEATURE_DEFINITIONS,
    getFeatureMinimumTier
} = require("../config/subscriptionTiers");
const {
    canAccess,
    getEntitlementContext
} = require("../services/entitlementService");

function requireFeature(featureKey) {
    return async (req, res, next) => {
        try {
            const allowed = await canAccess(req.therapistId, featureKey);
            if (allowed) return next();

            const { effectiveTier } =
                await getEntitlementContext(req.therapistId);
            return res.status(403).json({
                code: "UPGRADE_REQUIRED",
                message: `${FEATURE_DEFINITIONS[featureKey]?.label || "This feature"} is not available on your current plan.`,
                feature: featureKey,
                currentTier: effectiveTier.id,
                requiredTier: getFeatureMinimumTier(featureKey)
            });
        } catch (error) {
            console.error("Entitlement Check Error:", error);
            return res.status(500).json({
                message: "Unable to verify subscription access"
            });
        }
    };
}

function requireNoteTemplate() {
    return async (req, res, next) => {
        const templateType = req.body?.templateType || "general";
        const featureKey = `notes.template.${templateType}`;
        if (!Object.prototype.hasOwnProperty.call(FEATURE_DEFINITIONS, featureKey)) {
            return res.status(400).json({
                message: "Invalid note template type"
            });
        }
        return requireFeature(featureKey)(req, res, next);
    };
}

module.exports = {
    requireFeature,
    requireNoteTemplate
};
