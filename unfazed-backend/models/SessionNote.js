const mongoose = require("mongoose");

const sessionNoteSchema = new mongoose.Schema(
    {
        therapist: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Therapist",
            required: true,
            index: true
        },
        client: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Client",
            required: true,
            index: true
        },
        appointment: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Appointment",
            default: null
        },
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 200
        },
        noteType: {
            type: String,
            enum: ["private", "shared"],
            required: true,
            default: "private",
            index: true
        },
        templateType: {
            type: String,
            enum: ["general", "SOAP", "DAP"],
            required: true,
            default: "general"
        },
        subjective: {
            type: String,
            trim: true,
            maxlength: 10000,
            default: ""
        },
        objective: {
            type: String,
            trim: true,
            maxlength: 10000,
            default: ""
        },
        assessment: {
            type: String,
            trim: true,
            maxlength: 10000,
            default: ""
        },
        plan: {
            type: String,
            trim: true,
            maxlength: 10000,
            default: ""
        },
        content: {
            type: String,
            trim: true,
            maxlength: 20000,
            default: ""
        }
    },
    { timestamps: true }
);

sessionNoteSchema.index({ therapist: 1, client: 1, createdAt: -1 });
sessionNoteSchema.index({ therapist: 1, client: 1, noteType: 1 });

module.exports = mongoose.model("SessionNote", sessionNoteSchema);
