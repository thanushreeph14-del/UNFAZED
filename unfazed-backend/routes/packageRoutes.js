
const express = require("express");
const router = express.Router();

const {
    createPackage,
    getMyPackages,
    updatePackage,
    deletePackage
} = require("../controllers/packageController");

const authMiddleware = require("../middleware/authMiddleware");

// Create a new package
router.post(
    "/",
    authMiddleware,
    createPackage
);

// Get all packages belonging to logged-in therapist
router.get(
    "/",
    authMiddleware,
    getMyPackages
);

// Update a package
router.put(
    "/:packageId",
    authMiddleware,
    updatePackage
);

// Delete a package
router.delete(
    "/:packageId",
    authMiddleware,
    deletePackage
);

module.exports = router;
