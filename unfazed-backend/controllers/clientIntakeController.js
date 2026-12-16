
const mongoose = require("mongoose");
const Client = require("../models/Client");
const ClientIntake = require("../models/ClientIntake");

// Get intake information for a client
const getClientIntake = async (req, res) => {
    try {
        const { clientId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(clientId)) {
            return res.status(400).json({
                message: "Invalid client ID"
            });
        }

        const client = await Client.findOne({
            _id: clientId,
            therapist: req.therapistId
        });

        if (!client) {
            return res.status(404).json({
                message: "Client not found"
            });
        }

        const intake = await ClientIntake.findOne({
            client: clientId,
            therapist: req.therapistId
        });

        return res.status(200).json({
            message: "Client intake fetched successfully",
            intake
        });

    } catch (error) {
        console.error("Get Client Intake Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        return res.status(500).json({
            message: "Unable to fetch client intake"
        });
    }
};


// Create or update client intake
const saveClientIntake = async (req, res) => {
    try {
        const { clientId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(clientId)) {
            return res.status(400).json({
                message: "Invalid client ID"
            });
        }

        const client = await Client.findOne({
            _id: clientId,
            therapist: req.therapistId
        });

        if (!client) {
            return res.status(404).json({
                message: "Client not found"
            });
        }

        const {
            reasonForVisit,
            therapyGoals,
            backgroundInformation,
            relevantHealthInformation,
            emergencyContact,
            consent
        } = req.body;

        const stringFields = [
            reasonForVisit,
            therapyGoals,
            backgroundInformation,
            relevantHealthInformation
        ];

        if (stringFields.some(
            (value) => value !== undefined && typeof value !== "string"
        )) {
            return res.status(400).json({
                message: "Intake information must contain valid text"
            });
        }

        if (
            emergencyContact !== undefined &&
            (
                !emergencyContact ||
                typeof emergencyContact !== "object" ||
                Array.isArray(emergencyContact)
            )
        ) {
            return res.status(400).json({
                message: "Invalid emergency contact information"
            });
        }

        if (
            consent !== undefined &&
            (
                !consent ||
                typeof consent !== "object" ||
                typeof consent.agreed !== "boolean"
            )
        ) {
            return res.status(400).json({
                message: "Invalid consent information"
            });
        }

        const intakeData = {
            therapist: req.therapistId,
            client: clientId
        };

        if (reasonForVisit !== undefined) {
            intakeData.reasonForVisit = reasonForVisit;
        }

        if (therapyGoals !== undefined) {
            intakeData.therapyGoals = therapyGoals;
        }

        if (backgroundInformation !== undefined) {
            intakeData.backgroundInformation = backgroundInformation;
        }

        if (relevantHealthInformation !== undefined) {
            intakeData.relevantHealthInformation = relevantHealthInformation;
        }

        if (emergencyContact !== undefined) {
            intakeData.emergencyContact = {
                name: emergencyContact.name || "",
                phone: emergencyContact.phone || "",
                relationship: emergencyContact.relationship || ""
            };
        }

        if (consent !== undefined) {
            intakeData["consent.agreed"] = consent.agreed;

            if (consent.agreed) {
                intakeData["consent.consentDate"] = new Date();
            } else {
                intakeData["consent.consentDate"] = null;
            }
        }

        const intake = await ClientIntake.findOneAndUpdate(
            {
                client: clientId,
                therapist: req.therapistId
            },
            {
                $set: intakeData
            },
            {
                returnDocument: "after",
                upsert: true,
                runValidators: true,
                setDefaultsOnInsert: true
            }
        );

        return res.status(200).json({
            message: "Client intake saved successfully",
            intake
        });

    } catch (error) {
        console.error("Save Client Intake Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        if (error.code === 11000) {
            return res.status(409).json({
                message: "Client intake already exists"
            });
        }

        return res.status(500).json({
            message: "Unable to save client intake"
        });
    }
};

module.exports = {
    getClientIntake,
    saveClientIntake
};
