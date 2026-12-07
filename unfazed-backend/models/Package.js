
const mongoose = require("mongoose");

const packageSchema = new mongoose.Schema(
    {
        therapist: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Therapist",
            required: true,
            index: true
        },

        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100
        },

        description: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000
        },

        price: {
            type: Number,
            required: true,
            min: 0
        },

        sessions: {
            type: Number,
            required: true,
            min: 1
        },

        validityDays: {
            type: Number,
            required: true,
            min: 1
        },

        isActive: {
            type: Boolean,
            default: true
        }
    },
    {
        timestamps: true
    }
);

// Prevent duplicate package names for the same therapist
packageSchema.index(
    { therapist: 1, name: 1 },
    { unique: true }
);
packageSchema.index({ therapist: 1, isActive: 1 });

const Package = mongoose.model("Package", packageSchema);

module.exports = Package;
