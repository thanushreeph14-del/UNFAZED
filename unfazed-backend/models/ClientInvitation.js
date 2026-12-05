
const mongoose = require("mongoose");

const clientInvitationSchema = new mongoose.Schema(
    {
        therapist: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Therapist",
            required: true
        },

        client: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Client",
            required: true
        },

        email: {
            type: String,
            required: true,
            lowercase: true,
            trim: true
        },

        tokenHash: {
            type: String,
            required: true,
            unique: true,
            select: false
        },

        expiresAt: {
            type: Date,
            required: true
        },

        acceptedAt: {
            type: Date,
            default: null
        },

        status: {
            type: String,
            enum: ["pending", "accepted", "revoked"],
            default: "pending"
        }
    },
    {
        timestamps: true
    }
);

// Automatically remove expired invitation records
clientInvitationSchema.index(
    { expiresAt: 1 },
    { expireAfterSeconds: 0 }
);

const ClientInvitation = mongoose.model(
    "ClientInvitation",
    clientInvitationSchema
);

module.exports = ClientInvitation;
