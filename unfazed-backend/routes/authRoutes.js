
const express = require("express");

const {
    registerTherapist,
    loginTherapist
} = require("../controllers/authController");

const router = express.Router();

// Therapist registration
router.post("/register", registerTherapist);

// Therapist login
router.post("/login", loginTherapist);

module.exports = router;
