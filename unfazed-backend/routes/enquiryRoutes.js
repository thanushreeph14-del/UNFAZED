
const express = require("express");

const {
    createEnquiry,
    getMyEnquiries,
    updateEnquiryStatus
} = require("../controllers/enquiryController");

const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

// Public route: Clients submit enquiries
router.post("/:slug", createEnquiry);

// Protected route: Therapist views enquiries
router.get("/my-enquiries", authMiddleware, getMyEnquiries);

// Protected route: Therapist updates enquiry status
router.patch(
    "/:id/status",
    authMiddleware,
    updateEnquiryStatus
);

module.exports = router;
