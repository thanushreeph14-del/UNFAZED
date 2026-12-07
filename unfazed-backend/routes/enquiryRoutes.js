
const express = require("express");

const {
    createEnquiry,
    getMyEnquiries,
    updateEnquiryStatus
} = require("../controllers/enquiryController");

const authMiddleware = require("../middleware/authMiddleware");
const { middlewareFor } = require("../middleware/rateLimiters");
const { requireAllowedOrigin } = require(
    "../middleware/authRequestMiddleware"
);

const router = express.Router();

// Public route: Clients submit enquiries
router.post(
    "/:slug",
    requireAllowedOrigin,
    middlewareFor("publicEnquiry"),
    createEnquiry
);

// Protected route: Therapist views enquiries
router.get("/my-enquiries", authMiddleware, getMyEnquiries);

// Protected route: Therapist updates enquiry status
router.patch(
    "/:id/status",
    authMiddleware,
    updateEnquiryStatus
);

module.exports = router;
