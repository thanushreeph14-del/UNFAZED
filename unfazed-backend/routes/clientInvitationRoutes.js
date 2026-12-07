const express = require("express");
const router = express.Router();

const {
    createInvitation,
    verifyInvitation
} = require("../controllers/clientInvitationController");

const authMiddleware = require("../middleware/authMiddleware");
const { middlewareFor } = require("../middleware/rateLimiters");

// Therapist: Generate invitation
router.post("/", authMiddleware, createInvitation);

// Client: Verify invitation (public route)
router.get(
    "/verify/:token",
    middlewareFor("invitationVerification"),
    verifyInvitation
);

module.exports = router;
