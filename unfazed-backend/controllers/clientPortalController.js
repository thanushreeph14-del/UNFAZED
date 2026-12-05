
const Client = require("../models/Client");
const Appointment = require("../models/Appointment");
const ClientIntake = require("../models/ClientIntake");

// Get logged-in client's profile
const getClientProfile = async (req, res) => {
    try {
        const client = await Client.findOne({
            _id: req.clientId,
            therapist: req.therapistId
        }).populate("therapist", "name");

        if (!client) {
            return res.status(404).json({
                message: "Client profile not found"
            });
        }

        res.status(200).json({
            message: "Client profile fetched successfully",

            client: {
                id: client._id,
                name: client.name,
                email: client.email,
                phone: client.phone,
                status: client.status,
                createdAt: client.createdAt,

                therapist: client.therapist
                    ? {
                        name: client.therapist.name
                    }
                    : null
            }
        });

    } catch (error) {
        console.error("Get Client Profile Error:", error);

        res.status(500).json({
            message: "Unable to fetch client profile"
        });
    }
};

// Get logged-in client's appointments
const getClientAppointments = async (req, res) => {
    try {
        const appointments = await Appointment.find({
            client: req.clientId,
            therapist: req.therapistId
        })
            .sort({ appointmentDate: 1 })
            .select(
                "title appointmentDate endDate appointmentType status"
            );

        res.status(200).json({
            message: "Client appointments fetched successfully",
            appointments
        });

    } catch (error) {
        console.error("Get Client Appointments Error:", error);

        res.status(500).json({
            message: "Unable to fetch client appointments"
        });
    }
};

// Get logged-in client's own intake information
const getMyClientIntake = async (req, res) => {
    try {
        const intake = await ClientIntake.findOne({
            client: req.clientId,
            therapist: req.therapistId
        }).select(
            "reasonForVisit therapyGoals backgroundInformation relevantHealthInformation emergencyContact createdAt updatedAt"
        );

        if (!intake) {
            return res.status(200).json({
                message: "No intake information has been added yet",
                intake: null
            });
        }

        res.status(200).json({
            message: "Your intake information fetched successfully",

            intake: {
                reasonForVisit: intake.reasonForVisit,
                therapyGoals: intake.therapyGoals,
                backgroundInformation: intake.backgroundInformation,
                relevantHealthInformation:
                    intake.relevantHealthInformation,

                emergencyContact: intake.emergencyContact,

                createdAt: intake.createdAt,
                updatedAt: intake.updatedAt
            }
        });

    } catch (error) {
        console.error("Get Client Intake Error:", error);

        res.status(500).json({
            message: "Unable to fetch your intake information"
        });
    }
};

module.exports = {
    getClientProfile,
    getClientAppointments,
    getMyClientIntake
};
