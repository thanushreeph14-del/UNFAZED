
const express = require("express");

const {
    getMyAppointments,
    createAppointment,
    updateAppointmentStatus
} = require("../controllers/appointmentController");

const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

// All appointment routes require therapist authentication
router.use(authMiddleware);

// Get all appointments
router.get("/", getMyAppointments);

// Create a new appointment
router.post("/", createAppointment);

// Update appointment status
router.patch("/:id/status", updateAppointmentStatus);

module.exports = router;
