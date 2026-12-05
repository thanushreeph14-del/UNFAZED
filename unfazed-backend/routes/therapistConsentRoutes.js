
const express = require("express");
const router = express.Router();

const {
    getClientConsent
} = require("../controllers/therapistConsentController");

const authMiddleware = require("../middleware/authMiddleware");

// Get consent details for a specific therapist-owned client
router.get(
    "/:clientId",
    authMiddleware,
    getClientConsent
);

module.exports = router;
