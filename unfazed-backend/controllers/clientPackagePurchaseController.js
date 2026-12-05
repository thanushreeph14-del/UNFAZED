
const mongoose = require("mongoose");

const Package = require("../models/Package");
const ClientPackagePurchase = require("../models/ClientPackagePurchase");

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

        const purchase = await ClientPackagePurchase.create({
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
            remainingSessions: selectedPackage.sessions,
            status: "pending",
            currency: "INR"
        });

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
        const purchases = await ClientPackagePurchase.find({
            therapist: req.therapistId
        })
            .select("packageSnapshot status createdAt paymentVerifiedAt");

        const paidPurchases = purchases.filter(
            purchase => purchase.status === "paid"
        );

        const pendingPurchases = purchases.filter(
            purchase => purchase.status === "pending"
        );

        const failedPurchases = purchases.filter(
            purchase => purchase.status === "failed"
        );

        const totalRevenue = paidPurchases.reduce(
            (total, purchase) => {
                return total + (
                    Number(purchase.packageSnapshot?.price) || 0
                );
            },
            0
        );

        const pendingRevenue = pendingPurchases.reduce(
            (total, purchase) => {
                return total + (
                    Number(purchase.packageSnapshot?.price) || 0
                );
            },
            0
        );

        // MONTHLY REVENUE FOR THE CURRENT YEAR

        const currentYear = new Date().getFullYear();

        const monthlyRevenue = Array.from(
            { length: 12 },
            (_, index) => ({
                month: new Date(
                    currentYear,
                    index,
                    1
                ).toLocaleString("en-IN", {
                    month: "short"
                }),
                revenue: 0,
                purchases: 0
            })
        );

        paidPurchases.forEach(purchase => {
            const paymentDate =
                purchase.paymentVerifiedAt ||
                purchase.createdAt;

            if (!paymentDate) return;

            const date = new Date(paymentDate);

            if (date.getFullYear() !== currentYear) return;

            const monthIndex = date.getMonth();

            monthlyRevenue[monthIndex].revenue +=
                Number(purchase.packageSnapshot?.price) || 0;

            monthlyRevenue[monthIndex].purchases += 1;
        });

        // PAYMENT STATUS BREAKDOWN

        const paymentBreakdown = {
            paid: paidPurchases.length,
            pending: pendingPurchases.length,
            failed: failedPurchases.length,
            other: purchases.length -
                paidPurchases.length -
                pendingPurchases.length -
                failedPurchases.length
        };

        // RESPONSE

        return res.status(200).json({
            message: "Financial analytics fetched successfully",

            overview: {
                totalRevenue,
                pendingRevenue,
                totalPurchases: purchases.length,
                successfulPayments: paidPurchases.length,
                pendingPayments: pendingPurchases.length,
                failedPayments: failedPurchases.length
            },

            monthlyRevenue,

            paymentBreakdown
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
