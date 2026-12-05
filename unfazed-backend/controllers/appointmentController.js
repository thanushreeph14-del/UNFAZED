const mongoose = require("mongoose");

const Appointment = require("../models/Appointment");
const Client = require("../models/Client");

// Get all appointments belonging to the logged-in therapist
const getMyAppointments = async (req, res) => {
    try {
        const appointments = await Appointment.find({
            therapist: req.therapistId
        })
            .populate("client", "name email")
            .sort({ appointmentDate: 1 });

        res.status(200).json({
            message: "Appointments fetched successfully",
            appointments
        });

    } catch (error) {
        console.error("Get Appointments Error:", error);

        res.status(500).json({
            message: "Unable to fetch appointments"
        });
    }
};

// Create a new appointment
const createAppointment = async (req, res) => {
    try {
        const {
            clientId,
            title,
            appointmentDate,
            endDate,
            appointmentType,
            notes
        } = req.body;

        // Validate client ID
        if (!clientId || !mongoose.Types.ObjectId.isValid(clientId)) {
            return res.status(400).json({
                message: "A valid client ID is required"
            });
        }

        // Validate appointment dates
        if (!appointmentDate || !endDate) {
            return res.status(400).json({
                message: "Appointment start and end times are required"
            });
        }

        const start = new Date(appointmentDate);
        const end = new Date(endDate);

        if (
            Number.isNaN(start.getTime()) ||
            Number.isNaN(end.getTime())
        ) {
            return res.status(400).json({
                message: "Please provide valid appointment dates"
            });
        }

        // IMPORTANT: Reject appointments in the past
        const currentDateTime = new Date();

        if (start <= currentDateTime) {
            return res.status(400).json({
                message: "Cannot schedule an appointment in the past. Please select a future date and time."
            });
        }

        // End time must be after start time
        if (end <= start) {
            return res.status(400).json({
                message: "Appointment end time must be after start time"
            });
        }

        // Validate appointment type
        if (
            appointmentType &&
            !["online", "in-person"].includes(appointmentType)
        ) {
            return res.status(400).json({
                message: "Invalid appointment type"
            });
        }

        // Validate title
        if (
            title !== undefined &&
            (typeof title !== "string" || title.trim().length > 150)
        ) {
            return res.status(400).json({
                message: "Title must be a string of at most 150 characters"
            });
        }

        // Validate notes
        if (
            notes !== undefined &&
            (typeof notes !== "string" || notes.length > 1000)
        ) {
            return res.status(400).json({
                message: "Notes must be a string of at most 1000 characters"
            });
        }

        // Check that this client belongs to the logged-in therapist
        const client = await Client.findOne({
            _id: clientId,
            therapist: req.therapistId
        });

        if (!client) {
            return res.status(404).json({
                message: "Client not found"
            });
        }

        // Create appointment
        const appointment = await Appointment.create({
            therapist: req.therapistId,
            client: clientId,
            title: title?.trim() || "Therapy Session",
            appointmentDate: start,
            endDate: end,
            appointmentType: appointmentType || "online",
            notes: notes?.trim() || ""
        });

        const savedAppointment = await Appointment.findById(
            appointment._id
        ).populate("client", "name email");

        res.status(201).json({
            message: "Appointment created successfully",
            appointment: savedAppointment
        });

    } catch (error) {
        console.error("Create Appointment Error:", error);

        res.status(500).json({
            message: "Unable to create appointment"
        });
    }
};

// Update appointment status
const updateAppointmentStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid appointment ID"
            });
        }

        const allowedStatuses = [
            "scheduled",
            "completed",
            "cancelled",
            "no-show"
        ];

        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({
                message: "Invalid appointment status"
            });
        }

        const appointment = await Appointment.findOneAndUpdate(
            {
                _id: id,
                therapist: req.therapistId
            },
            {
                status
            },
            {
                new: true,
                runValidators: true
            }
        ).populate("client", "name email");

        if (!appointment) {
            return res.status(404).json({
                message: "Appointment not found"
            });
        }

        res.status(200).json({
            message: "Appointment status updated successfully",
            appointment
        });

    } catch (error) {
        console.error("Update Appointment Error:", error);

        res.status(500).json({
            message: "Unable to update appointment"
        });
    }
};

module.exports = {
    getMyAppointments,
    createAppointment,
    updateAppointmentStatus
};
