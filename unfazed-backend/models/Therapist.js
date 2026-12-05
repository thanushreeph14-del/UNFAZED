
const mongoose = require("mongoose");

const therapistSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },

        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },

        passwordHash: {
            type: String,
            required: true,
            select: false
        },

        slug: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },

        bio: {
            type: String,
            default: ""
        },

        specializations: {
            type: [String],
            default: []
        },

        languages: {
            type: [String],
            default: []
        }
    },
    {
        timestamps: true
    }
);

const Therapist = mongoose.model("Therapist", therapistSchema);

module.exports = Therapist;
