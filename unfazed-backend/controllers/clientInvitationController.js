
const crypto = require("crypto");

const ClientInvitation = require("../models/ClientInvitation");
const Client = require("../models/Client");

// Create a secure invitation
const createInvitation = async (req, res) => {
    try {
        const { clientId } = req.body;

        if (!clientId || !/^[0-9a-fA-F]{24}$/.test(clientId)) {
            return res.status(400).json({
                message: "Please provide a valid client ID"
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

        await ClientInvitation.updateMany(
            {
                therapist: req.therapistId,
                client: client._id,
                status: "pending"
            },
            {
                $set: { status: "revoked" }
            }
        );

        const token = crypto.randomBytes(32).toString("hex");

        const tokenHash = crypto
            .createHash("sha256")
            .update(token)
            .digest("hex");

        const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

        const invitation = await ClientInvitation.create({
            therapist: req.therapistId,
            client: client._id,
            email: client.email,
            tokenHash,
            expiresAt
        });

        const invitationLink =
            `${process.env.FRONTEND_URL || "http://localhost:5173"}/client-invitation/${token}`;

        res.status(201).json({
            message: "Client invitation created successfully",
            invitation: {
                id: invitation._id,
                email: invitation.email,
                expiresAt: invitation.expiresAt,
                status: invitation.status
            },
            invitationLink
        });

    } catch (error) {
        console.error("Create Invitation Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        res.status(500).json({
            message: "Unable to create client invitation"
        });
    }
};

// Verify a client invitation token
const verifyInvitation = async (req, res) => {
    try {
        const { token } = req.params;

        if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
            return res.status(400).json({
                message: "Invalid invitation link"
            });
        }

        const tokenHash = crypto
            .createHash("sha256")
            .update(token)
            .digest("hex");

        const invitation = await ClientInvitation.findOne({
            tokenHash
        })
            .select("+tokenHash")
            .populate("client", "name email")
            .populate("therapist", "name");

        if (!invitation) {
            return res.status(404).json({
                message: "Invitation not found or no longer available"
            });
        }

        if (invitation.status !== "pending") {
            return res.status(400).json({
                message: "This invitation is no longer active"
            });
        }

        if (invitation.expiresAt <= new Date()) {
            return res.status(400).json({
                message: "This invitation has expired"
            });
        }

        res.status(200).json({
            message: "Invitation verified successfully",
            invitation: {
                clientName: invitation.client.name,
                clientEmail: invitation.email,
                therapistName: invitation.therapist.name,
                expiresAt: invitation.expiresAt
            }
        });

    } catch (error) {
        console.error("Verify Invitation Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        res.status(500).json({
            message: "Unable to verify invitation"
        });
    }
};

module.exports = {
    createInvitation,
    verifyInvitation
};
