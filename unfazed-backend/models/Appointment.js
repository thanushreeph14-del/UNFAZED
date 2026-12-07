
const mongoose = require("mongoose");

const appointmentSchema = new mongoose.Schema(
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

        title: {
            type: String,
            trim: true,
            maxlength: 150,
            default: "Therapy Session"
        },

        appointmentDate: {
            type: Date,
            required: true
        },

        timeZone: {
            type: String,
            trim: true,
            maxlength: 100,
            default: null
        },

        endDate: {
            type: Date,
            required: true
        },

        appointmentType: {
            type: String,
            enum: ["online", "in-person"],
            default: "online"
        },

        status: {
            type: String,
            enum: ["scheduled", "completed", "cancelled", "no-show"],
            default: "scheduled"
        },

        notes: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: ""
        }
    },
    {
        timestamps: true
    }
);

appointmentSchema.index({
    therapist: 1,
    appointmentDate: 1
});
appointmentSchema.index({
    therapist: 1,
    status: 1,
    appointmentDate: 1
});

const Appointment = mongoose.model(
    "Appointment",
    appointmentSchema
);

module.exports = Appointment;
