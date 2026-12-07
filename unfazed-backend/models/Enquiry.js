
const mongoose = require("mongoose");

const enquirySchema = new mongoose.Schema(
    {
        therapist: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Therapist",
            required: true
        },

        clientName: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100
        },

        clientEmail: {
            type: String,
            required: true,
            lowercase: true,
            trim: true,
            maxlength: 254
        },

        clientPhone: {
            type: String,
            default: "",
            trim: true,
            maxlength: 32
        },

        subject: {
            type: String,
            required: true,
            default: "General enquiry",
            trim: true,
            maxlength: 150
        },

        message: {
            type: String,
            required: true,
            trim: true
        },

        duplicateKey: {
            type: String,
            select: false
        },

        duplicateWindow: {
            type: Date,
            select: false
        },

        status: {
            type: String,
            enum: ["new", "contacted", "closed"],
            default: "new"
        }
    },
    { timestamps: true }
);

enquirySchema.index(
    { therapist: 1, duplicateKey: 1, duplicateWindow: 1 },
    {
        unique: true,
        partialFilterExpression: {
            duplicateKey: { $type: "string" }
        }
    }
);

const Enquiry = mongoose.model("Enquiry", enquirySchema);

module.exports = Enquiry;
