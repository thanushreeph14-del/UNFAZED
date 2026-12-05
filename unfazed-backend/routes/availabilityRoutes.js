
const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    getMyAvailability,
    updateMyAvailability
} = require("../controllers/availabilityController");

// All availability routes require therapist login
router.use(authMiddleware);

// GET therapist availability
router.get("/", getMyAvailability);

// UPDATE therapist availability
router.put("/", updateMyAvailability);

module.exports = router;
