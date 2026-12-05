
const express = require("express");

const {
    getMyClients,
    createClient,
    updateClient,
    deleteClient
} = require("../controllers/clientController");

const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

// All client routes require therapist authentication
router.use(authMiddleware);

// Get all clients
router.get("/", getMyClients);

// Add a new client
router.post("/", createClient);

// Update client details
router.put("/:id", updateClient);

// Delete a client
router.delete("/:id", deleteClient);

module.exports = router;
