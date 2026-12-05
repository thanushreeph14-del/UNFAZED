
const express = require("express");
const router = express.Router();

const {
    registerClient,
    loginClient
} = require("../controllers/clientAuthController");

// Client registration using invitation
router.post("/register", registerClient);

// Client login
router.post("/login", loginClient);

module.exports = router;
