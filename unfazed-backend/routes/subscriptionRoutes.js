const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const { requireFeature } = require("../middleware/entitlementMiddleware");
const {
    getMySubscription,
    getAvailableTiers,
    getSubscriptionUsage,
    getSubscriptionFeatures,
    getBasicFinancialSummary,
    reconcileRazorpaySubscription,
    cancelSubscription,
    changeTierInTestMode,
    createRazorpaySubscription,
    verifyRazorpaySubscription
} = require("../controllers/subscriptionController");

const router = express.Router();

router.use(authMiddleware);

router.get("/", getMySubscription);
router.get("/tiers", getAvailableTiers);
router.get("/usage", getSubscriptionUsage);
router.get("/features", getSubscriptionFeatures);
router.get(
    "/financial-summary",
    requireFeature("financial.basic"),
    getBasicFinancialSummary
);
router.post("/razorpay/create", createRazorpaySubscription);
router.post("/razorpay/verify", verifyRazorpaySubscription);
router.post("/razorpay/reconcile", reconcileRazorpaySubscription);
router.post("/cancel", cancelSubscription);
router.post("/test-tier", changeTierInTestMode);

module.exports = router;
