
const express = require("express");
const router = express.Router();

const {
    getClientProfile,
    getClientAppointments,
    getMyClientIntake
} = require("../controllers/clientPortalController");

const {
    getAvailableClientPackages
} = require("../controllers/clientPackageController");

const {
    createPackagePurchase,
    getMyPackagePurchases
} = require("../controllers/clientPackagePurchaseController");

const clientAuthMiddleware = require("../middleware/clientAuthMiddleware");
const {
    listSharedNotesForClient
} = require("../controllers/sessionNoteController");

// All routes below require client authentication
router.use(clientAuthMiddleware);

// Client profile
router.get("/profile", getClientProfile);

// Client appointments
router.get("/appointments", getClientAppointments);

// Client intake
router.get("/intake", getMyClientIntake);

// Available therapy packages
router.get("/packages", getAvailableClientPackages);

// Shared clinical notes only
router.get("/notes", listSharedNotesForClient);

// Create a package purchase request
router.post("/package-purchases", createPackagePurchase);

// Get client's package purchase history
router.get("/package-purchases", getMyPackagePurchases);

module.exports = router;
