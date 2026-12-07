const mongoose = require("mongoose");

const Appointment = require("../models/Appointment");
const Client = require("../models/Client");
const appointmentScheduleService = require("../services/appointmentScheduleService");
const {
    notifyAppointmentEvent
} = require("../services/notificationService");

function isValidTimeZone(value) {
    if (value === undefined || value === null || value === "") return true;
    if (typeof value !== "string" || value.length > 100) return false;
    try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
    } catch {
        return false;
    }
}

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
        console.error("Get Appointments Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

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
            timeZone,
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
        if (!isValidTimeZone(timeZone)) {
            return res.status(400).json({
                message: "Please provide a valid appointment time zone."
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

        const reservation = await appointmentScheduleService.withAppointmentScheduleLock(
            req.therapistId,
            async (session) => {
                const client = await Client.findOne({
                    _id: clientId,
                    therapist: req.therapistId
                }).session(session);
                if (!client) return { kind: "client_not_found" };

                const overlappingAppointment = await Appointment.findOne({
                    therapist: req.therapistId,
                    status: { $ne: "cancelled" },
                    appointmentDate: { $lt: end },
                    endDate: { $gt: start }
                }).session(session).select("_id");
                if (overlappingAppointment) return { kind: "overlap" };

                const [appointment] = await Appointment.create([{
                    therapist: req.therapistId,
                    client: clientId,
                    title: title?.trim() || "Therapy Session",
                    appointmentDate: start,
                    timeZone: timeZone || null,
                    endDate: end,
                    appointmentType: appointmentType || "online",
                    notes: notes?.trim() || ""
                }], { session });
                return {
                    kind: "created",
                    appointmentId: appointment._id
                };
            }
        );

        if (reservation.kind === "client_not_found") {
            return res.status(404).json({
                message: "Client not found"
            });
        }
        if (reservation.kind === "overlap") {
            return res.status(409).json({
                message: "This time overlaps with another appointment"
            });
        }

        const savedAppointment = await Appointment.findById(
            reservation.appointmentId
        ).populate("client", "name email phone");

        // Keep notifications outside the retryable transaction callback.
        await notifyAppointmentEvent(savedAppointment, "appointment_booked");

        res.status(201).json({
            message: "Appointment created successfully",
            appointment: savedAppointment
        });

    } catch (error) {
        console.error("Create Appointment Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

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

        const reservation = await appointmentScheduleService.withAppointmentScheduleLock(
            req.therapistId,
            async (session) => {
                const existingAppointment = await Appointment.findOne({
                    _id: id,
                    therapist: req.therapistId
                }).session(session);
                if (!existingAppointment) return { kind: "not_found" };

                if (
                    status === "scheduled" &&
                    existingAppointment.status !== "scheduled"
                ) {
                    const overlappingAppointment = await Appointment.findOne({
                        _id: { $ne: id },
                        therapist: req.therapistId,
                        status: { $ne: "cancelled" },
                        appointmentDate: {
                            $lt: existingAppointment.endDate
                        },
                        endDate: {
                            $gt: existingAppointment.appointmentDate
                        }
                    }).session(session).select("_id");
                    if (overlappingAppointment) return { kind: "overlap" };
                }

                const previousStatus = existingAppointment.status;
                existingAppointment.status = status;
                await existingAppointment.save({ session });
                return {
                    kind: "updated",
                    appointmentId: existingAppointment._id,
                    shouldNotifyCancellation:
                        status === "cancelled" &&
                        previousStatus !== "cancelled"
                };
            }
        );

        if (reservation.kind === "not_found") {
            return res.status(404).json({
                message: "Appointment not found"
            });
        }
        if (reservation.kind === "overlap") {
            return res.status(409).json({
                message: "This time overlaps with another appointment"
            });
        }

        const appointment = await Appointment.findById(
            reservation.appointmentId
        ).populate("client", "name email phone");

        // Notifications run once after the transaction commits.
        if (reservation.shouldNotifyCancellation) {
            await notifyAppointmentEvent(
                appointment,
                "appointment_cancelled"
            );
        }

        res.status(200).json({
            message: "Appointment status updated successfully",
            appointment
        });

    } catch (error) {
        console.error("Update Appointment Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        res.status(500).json({
            message: "Unable to update appointment"
        });
    }
};

// Reschedule an appointment
const rescheduleAppointment = async (req, res) => {
    try {
        const { id } = req.params;
        const { appointmentDate, endDate, timeZone } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid appointment ID"
            });
        }

        const start = new Date(appointmentDate);
        const end = new Date(endDate);

        if (
            !appointmentDate ||
            !endDate ||
            Number.isNaN(start.getTime()) ||
            Number.isNaN(end.getTime()) ||
            start <= new Date()
        ) {
            return res.status(400).json({
                message: "Please provide valid future appointment dates"
            });
        }
        if (!isValidTimeZone(timeZone)) {
            return res.status(400).json({
                message: "Please provide a valid appointment time zone."
            });
        }

        if (end <= start) {
            return res.status(400).json({
                message: "Appointment end time must be after start time"
            });
        }

        const reservation = await appointmentScheduleService.withAppointmentScheduleLock(
            req.therapistId,
            async (session) => {
                const existing = await Appointment.findOne({
                    _id: id,
                    therapist: req.therapistId
                }).session(session);
                if (!existing) return { kind: "not_found" };

                const previousStart = existing.appointmentDate.getTime();
                const previousEnd = existing.endDate.getTime();
                const previousTimeZone = existing.timeZone;

                const overlappingAppointment = await Appointment.findOne({
                    _id: { $ne: existing._id },
                    therapist: req.therapistId,
                    status: { $ne: "cancelled" },
                    appointmentDate: { $lt: end },
                    endDate: { $gt: start }
                }).session(session).select("_id");
                if (overlappingAppointment) return { kind: "overlap" };

                existing.appointmentDate = start;
                existing.endDate = end;
                if (timeZone !== undefined) existing.timeZone = timeZone || null;
                existing.status = "scheduled";
                await existing.save({ session });

                return {
                    kind: "rescheduled",
                    appointmentId: existing._id,
                    shouldNotify:
                        previousStart !== existing.appointmentDate.getTime() ||
                        previousEnd !== existing.endDate.getTime() ||
                        (timeZone !== undefined &&
                            previousTimeZone !== existing.timeZone)
                };
            }
        );

        if (reservation.kind === "not_found") {
            return res.status(404).json({
                message: "Appointment not found"
            });
        }
        if (reservation.kind === "overlap") {
            return res.status(409).json({
                message: "This time overlaps with another appointment"
            });
        }

        const appointment = await Appointment.findById(
            reservation.appointmentId
        ).populate("client", "name email phone");

        // Notifications run once after the transaction commits.
        if (reservation.shouldNotify) {
            await notifyAppointmentEvent(
                appointment,
                "appointment_rescheduled"
            );
        }

        return res.status(200).json({
            message: "Appointment rescheduled successfully",
            appointment
        });
    } catch (error) {
        console.error("Reschedule Appointment Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        return res.status(500).json({
            message: "Unable to reschedule appointment"
        });
    }
};

module.exports = {
    getMyAppointments,
    createAppointment,
    updateAppointmentStatus,
    rescheduleAppointment
};
