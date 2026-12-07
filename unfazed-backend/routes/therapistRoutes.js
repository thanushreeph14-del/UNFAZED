
const express = require("express");

const {
    getMyProfile,
    updateMyProfile,
    getPublicProfile,
    getPublicTherapists
} = require("../controllers/therapistController");

const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

// ======================================
// PRIVATE THERAPIST ROUTES
// ======================================

// Get logged-in therapist profile
router.get("/me", authMiddleware, getMyProfile);

// Update logged-in therapist profile
router.put("/me", authMiddleware, updateMyProfile);


// ======================================
// PUBLIC THERAPIST ROUTE
// ======================================

// Directory route must precede the slug route.
router.get("/public", getPublicTherapists);

// Get public therapist profile using unique slug
router.get("/public/:slug", getPublicProfile);

module.exports = router;
