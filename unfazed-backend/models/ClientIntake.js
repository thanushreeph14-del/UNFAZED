
const mongoose = require("mongoose");

const clientIntakeSchema = new mongoose.Schema(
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

        reasonForVisit: {
            type: String,
            trim: true,
            maxlength: 2000,
            default: ""
        },

        therapyGoals: {
            type: String,
            trim: true,
            maxlength: 2000,
            default: ""
        },

        backgroundInformation: {
            type: String,
            trim: true,
            maxlength: 3000,
            default: ""
        },

        relevantHealthInformation: {
            type: String,
            trim: true,
            maxlength: 3000,
            default: ""
        },

        emergencyContact: {
            name: {
                type: String,
                trim: true,
                maxlength: 100,
                default: ""
            },
            phone: {
                type: String,
                trim: true,
                maxlength: 20,
                default: ""
            },
            relationship: {
                type: String,
                trim: true,
                maxlength: 50,
                default: ""
            }
        },

        consent: {
            agreed: {
                type: Boolean,
                default: false
            },
            consentTextVersion: {
                type: String,
                default: "1.0"
            },
            consentDate: {
                type: Date,
                default: null
            }
        }
    },
    {
        timestamps: true
    }
);

// One intake record per client for each therapist
clientIntakeSchema.index(
    { therapist: 1, client: 1 },
    { unique: true }
);

const ClientIntake = mongoose.model(
    "ClientIntake",
    clientIntakeSchema
);

module.exports = ClientIntake;
