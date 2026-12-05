
const mongoose = require("mongoose");

// ==========================================
// WEEKLY WORKING HOURS
// ==========================================

const weeklyScheduleSchema = new mongoose.Schema(
    {
        dayOfWeek: {
            type: Number,
            required: true,
            min: 0,
            max: 6
        },

        isAvailable: {
            type: Boolean,
            default: false
        },

        startTime: {
            type: String,
            default: "09:00"
        },

        endTime: {
            type: String,
            default: "17:00"
        }
    },
    { _id: false }
);

// ==========================================
// ONE-TIME DATE OVERRIDES
// ==========================================

const dateOverrideSchema = new mongoose.Schema(
    {
        date: {
            type: String,
            required: true
        },

        isAvailable: {
            type: Boolean,
            default: false
        },

        startTime: {
            type: String,
            default: "09:00"
        },

        endTime: {
            type: String,
            default: "17:00"
        },

        reason: {
            type: String,
            default: ""
        }
    }
);

// ==========================================
// BLOCKED TIME SLOTS
// ==========================================

const blockedSlotSchema = new mongoose.Schema(
    {
        startAt: {
            type: Date,
            required: true
        },

        endAt: {
            type: Date,
            required: true
        },

        reason: {
            type: String,
            default: ""
        }
    }
);

// ==========================================
// MAIN AVAILABILITY SCHEMA
// ==========================================

const availabilitySchema = new mongoose.Schema(
    {
        therapist: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Therapist",
            required: true,
            unique: true
        },

        timezone: {
            type: String,
            default: "Asia/Kolkata"
        },

        weeklySchedule: {
            type: [weeklyScheduleSchema],
            default: []
        },

        sessionDurations: {
            type: [Number],
            enum: [30, 45, 60, 90],
            default: [30, 45, 60]
        },

        bufferMinutes: {
            type: Number,
            default: 10,
            min: 0,
            max: 120
        },

        dateOverrides: {
            type: [dateOverrideSchema],
            default: []
        },

        blockedSlots: {
            type: [blockedSlotSchema],
            default: []
        }
    },
    {
        timestamps: true
    }
);

// ==========================================
// EXPORT MODEL
// ==========================================

module.exports = mongoose.model(
    "Availability",
    availabilitySchema
);
