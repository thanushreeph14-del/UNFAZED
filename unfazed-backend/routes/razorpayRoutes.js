
const express = require("express");
const router = express.Router();

const {
    createRazorpayOrder,
    verifyRazorpayPayment
} = require("../controllers/razorpayController");

const clientAuthMiddleware = require("../middleware/clientAuthMiddleware");

// Create Razorpay order
router.post(
    "/create-order",
    clientAuthMiddleware,
    createRazorpayOrder
);

// Verify Razorpay payment
router.post(
    "/verify-payment",
    clientAuthMiddleware,
    verifyRazorpayPayment
);

module.exports = router;
