
const mongoose = require("mongoose");

const Package = require("../models/Package");
const ClientPackagePurchase = require("../models/ClientPackagePurchase");
const {
    getEntitlementContext
} = require("../services/entitlementService");
const {
    getFeatureMinimumTier
} = require("../config/subscriptionTiers");
const {
    getTherapistAnalytics
} = require("../services/therapistAnalyticsService");

// ==========================================
// CREATE A PENDING PACKAGE PURCHASE
// ==========================================

const createPackagePurchase = async (req, res) => {
    try {
        const { packageId } = req.body;

        if (
            !packageId ||
            !mongoose.Types.ObjectId.isValid(packageId)
        ) {
            return res.status(400).json({
                message: "Please provide a valid package ID"
            });
        }

        const selectedPackage = await Package.findOne({
            _id: packageId,
            therapist: req.therapistId,
            isActive: true
        });

        if (!selectedPackage) {
            return res.status(404).json({
                message: "Package not found or unavailable"
            });
        }

        const existingPurchase = await ClientPackagePurchase.findOne({
            client: req.clientId,
            clientAccount: req.clientAccountId,
            therapist: req.therapistId,
            package: selectedPackage._id,
            status: { $in: ["pending", "failed"] }
        }).sort({ createdAt: -1 });

        const purchase = existingPurchase || await ClientPackagePurchase.create({
            client: req.clientId,
            clientAccount: req.clientAccountId,
            therapist: req.therapistId,
            package: selectedPackage._id,
            packageSnapshot: {
                name: selectedPackage.name,
                description: selectedPackage.description,
                price: selectedPackage.price,
                sessions: selectedPackage.sessions,
                validityDays: selectedPackage.validityDays
            },
            totalSessions: selectedPackage.sessions,
            remainingSessions: 0,
            status: "pending",
            currency: "INR"
        });
        if (existingPurchase && existingPurchase.remainingSessions !== 0) {
            existingPurchase.remainingSessions = 0;
            await existingPurchase.save();
        }

        return res.status(201).json({
            message: "Package purchase request created successfully",
            purchase
        });

    } catch (error) {
        console.error("Create Package Purchase Error:", error);

        return res.status(500).json({
            message: "Unable to create package purchase"
        });
    }
};

// ==========================================
// GET PURCHASE HISTORY FOR LOGGED-IN CLIENT
// ==========================================

const getMyPackagePurchases = async (req, res) => {
    try {
        const purchases = await ClientPackagePurchase.find({
            client: req.clientId,
            clientAccount: req.clientAccountId,
            therapist: req.therapistId
        })
            .select("-__v")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            message: "Package purchase history fetched successfully",
            purchases
        });

    } catch (error) {
        console.error("Get Package Purchases Error:", error);

        return res.status(500).json({
            message: "Unable to fetch package purchase history"
        });
    }
};

// ==========================================
// GET ALL PURCHASES FOR LOGGED-IN THERAPIST
// ==========================================

const getTherapistPackagePurchases = async (req, res) => {
    try {
        const purchases = await ClientPackagePurchase.find({
            therapist: req.therapistId
        })
            .populate("client", "name email phone")
            .populate("clientAccount", "email")
            .select("-__v")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            message: "Therapist payment history fetched successfully",
            totalPurchases: purchases.length,
            purchases
        });

    } catch (error) {
        console.error("Get Therapist Package Purchases Error:", error);

        return res.status(500).json({
            message: "Unable to fetch therapist payment history"
        });
    }
};

// ==========================================
// GET FINANCIAL ANALYTICS FOR THERAPIST
// ==========================================

const getTherapistFinancialAnalytics = async (req, res) => {
    try {
        const { effectiveTier, featureKeys } =
            await getEntitlementContext(req.therapistId);
        const basicAccess =
            featureKeys.includes("analytics.basic") &&
            featureKeys.includes("financial.basic");
        if (!basicAccess) {
            return res.status(403).json({
                code: "UPGRADE_REQUIRED",
                feature: "analytics.basic",
                currentTier: effectiveTier.id,
                requiredTier: getFeatureMinimumTier("analytics.basic"),
                message: "Basic analytics are not available on your current plan."
            });
        }

        const analytics = await getTherapistAnalytics(
            req.therapistId,
            req.query,
            featureKeys.includes("analytics.advanced")
        );
        if (analytics.error) {
            return res.status(400).json({ message: analytics.error });
        }
        return res.status(200).json({
            message: "Therapist analytics fetched successfully",
            ...analytics
        });

    } catch (error) {
        console.error(
            "Get Therapist Financial Analytics Error:",
            error
        );

        return res.status(500).json({
            message: "Unable to fetch financial analytics"
        });
    }
};

// ==========================================
// EXPORT CONTROLLER FUNCTIONS
// ==========================================

module.exports = {
    createPackagePurchase,
    getMyPackagePurchases,
    getTherapistPackagePurchases,
    getTherapistFinancialAnalytics
};
