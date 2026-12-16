
const FEATURE_DEFINITIONS = {
    "dashboard.basic": {
        label: "Basic dashboard",
        description: "Practice overview and core dashboard"
    },
    "appointments.basic": {
        label: "Basic appointments",
        description: "Availability and appointment management"
    },
    "notes.basic": {
        label: "Basic clinical notes",
        description: "Create and manage clinical notes"
    },
    "notes.template.general": {
        label: "General note template",
        description: "Use the general clinical note template"
    },
    "notes.template.SOAP": {
        label: "SOAP note template",
        description: "Use the SOAP clinical note template"
    },
    "notes.template.DAP": {
        label: "DAP note template",
        description: "Use the DAP clinical note template"
    },
    "financial.basic": {
        label: "Basic financial summary",
        description: "View a basic summary of package payments"
    },
    "analytics.basic": {
        label: "Basic practice analytics",
        description: "View active clients, new clients, and appointment totals"
    },
    "analytics.advanced": {
        label: "Advanced financial analytics",
        description: "View revenue charts, payment breakdowns and exports"
    },
    "clients.enhanced": {
        label: "Enhanced client management",
        description: "Access enhanced client-management tools"
    },
    "analytics.premium": {
        label: "Premium analytics",
        description: "Premium analytics capabilities"
    }
};

const TIERS = {
    free: {
        id: "free",
        name: "Free",
        description: "Essential tools for starting a practice",
        limits: { activeClients: 5 },
        billing: {
            amount: 0,
            amountInPaise: 0,
            currency: "INR",
            cycle: "none"
        },
        inherits: [],
        features: [
            "dashboard.basic",
            "appointments.basic",
            "notes.basic",
            "notes.template.general",
            "financial.basic",
            "analytics.basic"
        ]
    },

    professional: {
        id: "professional",
        name: "Professional",
        description: "More capacity and advanced practice tools",
        limits: { activeClients: 50 },
        billing: {
            amount: 499,
            amountInPaise: 49900,
            currency: "INR",
            cycle: "monthly"
        },
        inherits: ["free"],
        features: [
            "notes.template.SOAP",
            "notes.template.DAP",
            "analytics.advanced",
            "clients.enhanced"
        ]
    },

    premium: {
        id: "premium",
        name: "Premium",
        description: "Unlimited active clients and premium capabilities",
        limits: { activeClients: null },
        billing: {
            amount: 999,
            amountInPaise: 99900,
            currency: "INR",
            cycle: "monthly"
        },
        inherits: ["professional"],
        features: ["analytics.premium"]
    }
};

function getTierFeatureKeys(tierId, visited = new Set()) {
    const tier = TIERS[tierId];

    if (
        !Object.prototype.hasOwnProperty.call(TIERS, tierId) ||
        !tier ||
        visited.has(tierId)
    ) {
        return [];
    }

    visited.add(tierId);

    return [
        ...new Set([
            ...tier.inherits.flatMap((parentId) =>
                getTierFeatureKeys(parentId, visited)
            ),
            ...tier.features
        ])
    ];
}

function getFeatureMinimumTier(featureKey) {
    return Object.values(TIERS).find((tier) =>
        getTierFeatureKeys(tier.id).includes(featureKey)
    )?.id || null;
}

function getPublicTiers() {
    return Object.values(TIERS).map((tier) => ({
        id: tier.id,
        name: tier.name,
        description: tier.description,
        limits: tier.limits,
        billing: tier.billing,
        features: getTierFeatureKeys(tier.id).map((key) => ({
            key,
            ...FEATURE_DEFINITIONS[key]
        }))
    }));
}

module.exports = {
    FEATURE_DEFINITIONS,
    TIERS,
    getTierFeatureKeys,
    getFeatureMinimumTier,
    getPublicTiers
};
