const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const {
    requireFeature,
    requireNoteTemplate
} = require("../middleware/entitlementMiddleware");
const {
    createNote,
    listNotesForClient,
    getNote,
    updateNote,
    deleteNote,
    shareNote
} = require("../controllers/sessionNoteController");

router.use(authMiddleware);

router.post(
    "/",
    requireFeature("notes.basic"),
    requireNoteTemplate(),
    createNote
);
router.get("/client/:clientId", listNotesForClient);
router.get("/:noteId", getNote);
router.put("/:noteId", updateNote);
router.patch("/:noteId/share", shareNote);
router.delete("/:noteId", deleteNote);

module.exports = router;
