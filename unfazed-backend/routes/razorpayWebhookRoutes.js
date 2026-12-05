
const express = require("express");
const router = express.Router();

const {
    handleRazorpayWebhook
} = require("../controllers/razorpayWebhookController");

// Razorpay sends payment confirmation to this endpoint
router.post("/", handleRazorpayWebhook);

module.exports = router;
