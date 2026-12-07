
const express = require("express");

const {
    registerTherapist,
    loginTherapist
} = require("../controllers/authController");
const {
    createForgotPasswordHandler,
    createResetPasswordHandler
} = require("../controllers/passwordResetController");
const { middlewareFor } = require("../middleware/rateLimiters");
const {
    requireAllowedOrigin,
    requireCsrfToken
} = require("../middleware/authRequestMiddleware");
const authMiddleware = require("../middleware/authMiddleware");
const { createRoleHandlers } = require(
    "../controllers/authSessionController"
);

const router = express.Router();
const sessionHandlers = createRoleHandlers("therapist");
const forgotPassword = createForgotPasswordHandler("therapist");
const resetPassword = createResetPasswordHandler("therapist");

// Therapist registration
router.post(
    "/register",
    requireAllowedOrigin,
    middlewareFor("therapistRegistration"),
    registerTherapist
);

// Therapist login
router.post(
    "/login",
    requireAllowedOrigin,
    middlewareFor("therapistLogin"),
    loginTherapist
);
router.post(
    "/forgot-password",
    requireAllowedOrigin,
    middlewareFor("therapistPasswordResetRequest"),
    forgotPassword
);
router.post(
    "/reset-password",
    requireAllowedOrigin,
    middlewareFor("therapistPasswordResetSubmit"),
    resetPassword
);
router.post(
    "/csrf",
    requireAllowedOrigin,
    sessionHandlers.csrf
);
router.post(
    "/refresh",
    requireAllowedOrigin,
    requireCsrfToken("therapist"),
    sessionHandlers.refresh
);
router.post(
    "/logout",
    requireAllowedOrigin,
    requireCsrfToken("therapist"),
    sessionHandlers.logout
);
router.post(
    "/logout-all",
    requireAllowedOrigin,
    requireCsrfToken("therapist"),
    authMiddleware,
    sessionHandlers.logoutAll
);

module.exports = router;
