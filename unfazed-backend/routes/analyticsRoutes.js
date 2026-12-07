const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const {
    getTherapistFinancialAnalytics
} = require("../controllers/clientPackagePurchaseController");

const router = express.Router();

router.get(
    "/dashboard",
    authMiddleware,
    getTherapistFinancialAnalytics
);

module.exports = router;
