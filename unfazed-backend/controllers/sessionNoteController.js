const mongoose = require("mongoose");
const SessionNote = require("../models/SessionNote");
const Client = require("../models/Client");
const Appointment = require("../models/Appointment");
const {
    canAccess,
    getEntitlementContext
} = require("../services/entitlementService");

const allowedTemplates = ["general", "SOAP", "DAP"];
const allowedNoteTypes = ["private", "shared"];

const isValidId = (value) =>
    typeof value === "string" &&
    /^[0-9a-fA-F]{24}$/.test(value);

const verifyOwnedClient = async (therapistId, clientId) => {
    if (!isValidId(clientId)) return null;

    return Client.findOne({
        _id: clientId,
        therapist: therapistId
    });
};

const noteResponseFields = [
    "title",
    "noteType",
    "templateType",
    "subjective",
    "objective",
    "assessment",
    "plan",
    "content",
    "appointment",
    "createdAt",
    "updatedAt"
];

const createNote = async (req, res) => {
    try {
        const {
            clientId,
            appointmentId,
            title,
            noteType,
            templateType,
            subjective,
            objective,
            assessment,
            plan,
            content
        } = req.body;

        const client = await verifyOwnedClient(req.therapistId, clientId);
        if (!client) {
            return res.status(404).json({ message: "Client not found" });
        }

        if (
            typeof title !== "string" ||
            !title.trim() ||
            title.trim().length > 200
        ) {
            return res.status(400).json({ message: "A valid note title is required" });
        }

        if (!allowedNoteTypes.includes(noteType)) {
            return res.status(400).json({ message: "Note type must be private or shared" });
        }

        if (!allowedTemplates.includes(templateType || "general")) {
            return res.status(400).json({ message: "Invalid note template type" });
        }

        if (appointmentId) {
            if (!isValidId(appointmentId)) {
                return res.status(400).json({ message: "Invalid appointment ID" });
            }

            const appointment = await Appointment.findOne({
                _id: appointmentId,
                therapist: req.therapistId,
                client: clientId
            });

            if (!appointment) {
                return res.status(404).json({
                    message: "Appointment not found for this client"
                });
            }
        }

        const note = await SessionNote.create({
            therapist: req.therapistId,
            client: clientId,
            appointment: appointmentId || null,
            title: title.trim(),
            noteType,
            templateType: templateType || "general",
            subjective: typeof subjective === "string" ? subjective : "",
            objective: typeof objective === "string" ? objective : "",
            assessment: typeof assessment === "string" ? assessment : "",
            plan: typeof plan === "string" ? plan : "",
            content: typeof content === "string" ? content : ""
        });

        return res.status(201).json({
            message: "Clinical note created successfully",
            note
        });
    } catch (error) {
        console.error("Create Session Note Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });
        return res.status(500).json({ message: "Unable to create clinical note" });
    }
};

const listNotesForClient = async (req, res) => {
    try {
        const { clientId } = req.params;
        const client = await verifyOwnedClient(req.therapistId, clientId);

        if (!client) {
            return res.status(404).json({ message: "Client not found" });
        }

        const notes = await SessionNote.find({
            therapist: req.therapistId,
            client: clientId
        })
            .populate("appointment", "title appointmentDate endDate status")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            message: "Clinical notes fetched successfully",
            notes
        });
    } catch (error) {
        console.error("List Session Notes Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });
        return res.status(500).json({ message: "Unable to fetch clinical notes" });
    }
};

const getNote = async (req, res) => {
    try {
        const { noteId } = req.params;
        if (!isValidId(noteId)) {
            return res.status(400).json({ message: "Invalid note ID" });
        }

        const note = await SessionNote.findOne({
            _id: noteId,
            therapist: req.therapistId
        }).populate("appointment", "title appointmentDate endDate status");

        if (!note) {
            return res.status(404).json({ message: "Clinical note not found" });
        }

        return res.status(200).json({
            message: "Clinical note fetched successfully",
            note
        });
    } catch (error) {
        console.error("Get Session Note Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });
        return res.status(500).json({ message: "Unable to fetch clinical note" });
    }
};

const updateNote = async (req, res) => {
    try {
        const { noteId } = req.params;
        if (!isValidId(noteId)) {
            return res.status(400).json({ message: "Invalid note ID" });
        }

        const note = await SessionNote.findOne({
            _id: noteId,
            therapist: req.therapistId
        });

        if (!note) {
            return res.status(404).json({ message: "Clinical note not found" });
        }

        const effectiveTemplate = req.body.templateType || note.templateType;
        if (!allowedTemplates.includes(effectiveTemplate)) {
            return res.status(400).json({ message: "Invalid note template type" });
        }
        const templateFeature = `notes.template.${effectiveTemplate}`;
        if (!await canAccess(req.therapistId, templateFeature)) {
            const { effectiveTier } =
                await getEntitlementContext(req.therapistId);
            return res.status(403).json({
                code: "UPGRADE_REQUIRED",
                message: `${effectiveTemplate} notes are not available on your current plan.`,
                feature: templateFeature,
                currentTier: effectiveTier.id
            });
        }

        if ("therapist" in req.body || "client" in req.body || "clientId" in req.body || "therapistId" in req.body) {
            return res.status(400).json({ message: "Note ownership cannot be changed" });
        }

        if ("noteType" in req.body) {
            return res.status(400).json({
                message: "Use the explicit share action to change note visibility"
            });
        }

        const allowedFields = [
            "title",
            "templateType",
            "subjective",
            "objective",
            "assessment",
            "plan",
            "content",
            "appointmentId"
        ];

        const updates = {};
        for (const field of allowedFields) {
            if (req.body[field] !== undefined) updates[field] = req.body[field];
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ message: "No valid note fields provided" });
        }

        if (updates.title !== undefined) {
            if (
                typeof updates.title !== "string" ||
                !updates.title.trim() ||
                updates.title.trim().length > 200
            ) {
                return res.status(400).json({ message: "A valid note title is required" });
            }
            note.title = updates.title.trim();
        }

        if (updates.templateType !== undefined) {
            if (!allowedTemplates.includes(updates.templateType)) {
                return res.status(400).json({ message: "Invalid note template type" });
            }
            note.templateType = updates.templateType;
        }

        for (const field of ["subjective", "objective", "assessment", "plan", "content"]) {
            if (updates[field] !== undefined) {
                if (typeof updates[field] !== "string") {
                    return res.status(400).json({ message: `${field} must be text` });
                }
                note[field] = updates[field];
            }
        }

        if (updates.appointmentId !== undefined) {
            if (updates.appointmentId && !isValidId(updates.appointmentId)) {
                return res.status(400).json({ message: "Invalid appointment ID" });
            }

            if (updates.appointmentId) {
                const appointment = await Appointment.findOne({
                    _id: updates.appointmentId,
                    therapist: req.therapistId,
                    client: note.client
                });
                if (!appointment) {
                    return res.status(404).json({
                        message: "Appointment not found for this note's client"
                    });
                }
            }
            note.appointment = updates.appointmentId || null;
        }

        await note.save();
        await note.populate("appointment", "title appointmentDate endDate status");

        return res.status(200).json({
            message: "Clinical note updated successfully",
            note
        });
    } catch (error) {
        console.error("Update Session Note Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });
        return res.status(500).json({ message: "Unable to update clinical note" });
    }
};

const deleteNote = async (req, res) => {
    try {
        const { noteId } = req.params;
        if (!isValidId(noteId)) {
            return res.status(400).json({ message: "Invalid note ID" });
        }

        const note = await SessionNote.findOneAndDelete({
            _id: noteId,
            therapist: req.therapistId
        });

        if (!note) {
            return res.status(404).json({ message: "Clinical note not found" });
        }

        return res.status(200).json({
            message: "Clinical note deleted successfully"
        });
    } catch (error) {
        console.error("Delete Session Note Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });
        return res.status(500).json({ message: "Unable to delete clinical note" });
    }
};

const shareNote = async (req, res) => {
    try {
        const { noteId } = req.params;
        if (!isValidId(noteId)) {
            return res.status(400).json({ message: "Invalid note ID" });
        }

        const note = await SessionNote.findOne({
            _id: noteId,
            therapist: req.therapistId
        });

        if (!note) {
            return res.status(404).json({ message: "Clinical note not found" });
        }

        note.noteType = "shared";
        await note.save();

        return res.status(200).json({
            message: "Clinical note shared successfully",
            note
        });
    } catch (error) {
        console.error("Share Session Note Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });
        return res.status(500).json({ message: "Unable to share clinical note" });
    }
};

const listSharedNotesForClient = async (req, res) => {
    try {
        const notes = await SessionNote.find({
            therapist: req.therapistId,
            client: req.clientId,
            noteType: "shared"
        })
            .select(
                "-_id title templateType subjective objective assessment plan content createdAt updatedAt"
            )
            .sort({ createdAt: -1 })
            .lean();

        return res.status(200).json({
            message: "Shared clinical notes fetched successfully",
            notes
        });
    } catch (error) {
        console.error("List Shared Notes Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });
        return res.status(500).json({ message: "Unable to fetch shared clinical notes" });
    }
};

module.exports = {
    createNote,
    listNotesForClient,
    getNote,
    updateNote,
    deleteNote,
    shareNote,
    listSharedNotesForClient
};
