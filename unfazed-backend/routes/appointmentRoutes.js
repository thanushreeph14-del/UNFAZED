
const express = require("express");

const {
    getMyAppointments,
    createAppointment,
    updateAppointmentStatus,
    rescheduleAppointment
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

// Reschedule appointment date and time
router.put("/:id", rescheduleAppointment);

module.exports = router;
