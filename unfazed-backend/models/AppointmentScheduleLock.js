const mongoose = require("mongoose");

const appointmentScheduleLockSchema = new mongoose.Schema(
    {
        _id: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        version: {
            type: Number,
            default: 0
        }
    },
    {
        collection: "appointment_schedule_locks",
        versionKey: false
    }
);

module.exports = mongoose.model(
    "AppointmentScheduleLock",
    appointmentScheduleLockSchema
);
