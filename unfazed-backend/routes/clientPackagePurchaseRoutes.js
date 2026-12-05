
const express = require("express");
const router = express.Router();

const {
    createPackagePurchase,
    getMyPackagePurchases,
    getTherapistPackagePurchases,
    getTherapistFinancialAnalytics
} = require("../controllers/clientPackagePurchaseController");

const clientAuthMiddleware = require("../middleware/clientAuthMiddleware");
const authMiddleware = require("../middleware/authMiddleware");

// CLIENT: Create package purchase
router.post(
    "/",
    clientAuthMiddleware,
    createPackagePurchase
);

// CLIENT: Get own purchase history
router.get(
    "/",
    clientAuthMiddleware,
    getMyPackagePurchases
);

// THERAPIST: Get payment history
router.get(
    "/therapist-history",
    authMiddleware,
    getTherapistPackagePurchases
);

// THERAPIST: Get financial analytics
router.get(
    "/therapist-analytics",
    authMiddleware,
    getTherapistFinancialAnalytics
);

module.exports = router;
