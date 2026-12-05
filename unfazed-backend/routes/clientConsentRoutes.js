
const express = require("express");
const router = express.Router();

const {
    getConsentInformation,
    acceptConsent,
    withdrawConsent
} = require("../controllers/clientConsentController");

const clientAuthMiddleware = require("../middleware/clientAuthMiddleware");

// Get consent information
router.get(
    "/",
    clientAuthMiddleware,
    getConsentInformation
);

// Accept consent
router.post(
    "/accept",
    clientAuthMiddleware,
    acceptConsent
);

// Withdraw consent
router.post(
    "/withdraw",
    clientAuthMiddleware,
    withdrawConsent
);

module.exports = router;
