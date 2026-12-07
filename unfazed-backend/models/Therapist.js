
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

        isActive: {
            type: Boolean,
            default: true
        },

        isPublished: {
            type: Boolean,
            default: false
        },

        profileImage: {
            type: String,
            default: "",
            trim: true,
            maxlength: 2048
        },

        publicEmail: {
            type: String,
            default: "",
            lowercase: true,
            trim: true,
            maxlength: 254
        },

        publicPhone: {
            type: String,
            default: "",
            trim: true,
            maxlength: 32
        },

        bio: {
            type: String,
            default: "",
            maxlength: 2000
        },

        specializations: {
            type: [String],
            default: []
        },

        languages: {
            type: [String],
            default: []
        },

        notificationPreferences: {
            emailEnabled: {
                type: Boolean,
                default: false
            },
            whatsappEnabled: {
                type: Boolean,
                default: false
            },
            reminderHours: {
                type: [Number],
                enum: [1, 24],
                default: [24, 1]
            },
            timeZone: {
                type: String,
                default: "UTC",
                trim: true,
                maxlength: 100
            }
        }
    },
    {
        timestamps: true
    }
);

const Therapist = mongoose.model("Therapist", therapistSchema);

module.exports = Therapist;
