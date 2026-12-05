
const express = require("express");

const {
    getClientIntake,
    saveClientIntake
} = require("../controllers/clientIntakeController");

const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

// All intake routes require therapist authentication
router.use(authMiddleware);

// Get intake details for a particular client
router.get("/:clientId", getClientIntake);

// Create or update intake details
router.put("/:clientId", saveClientIntake);

module.exports = router;
