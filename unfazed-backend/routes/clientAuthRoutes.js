
const express = require("express");
const router = express.Router();

const {
    registerClient,
    loginClient
} = require("../controllers/clientAuthController");
const {
    createForgotPasswordHandler,
    createResetPasswordHandler
} = require("../controllers/passwordResetController");
const { middlewareFor } = require("../middleware/rateLimiters");
const {
    requireAllowedOrigin,
    requireCsrfToken
} = require("../middleware/authRequestMiddleware");
const clientAuthMiddleware = require(
    "../middleware/clientAuthMiddleware"
);
const { createRoleHandlers } = require(
    "../controllers/authSessionController"
);

// Client registration using invitation
const sessionHandlers = createRoleHandlers("client");
const forgotPassword = createForgotPasswordHandler("client");
const resetPassword = createResetPasswordHandler("client");
router.post(
    "/register",
    requireAllowedOrigin,
    middlewareFor("clientRegistration"),
    registerClient
);

// Client login
router.post(
    "/login",
    requireAllowedOrigin,
    middlewareFor("clientLogin"),
    loginClient
);
router.post(
    "/forgot-password",
    requireAllowedOrigin,
    middlewareFor("clientPasswordResetRequest"),
    forgotPassword
);
router.post(
    "/reset-password",
    requireAllowedOrigin,
    middlewareFor("clientPasswordResetSubmit"),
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
    requireCsrfToken("client"),
    sessionHandlers.refresh
);
router.post(
    "/logout",
    requireAllowedOrigin,
    requireCsrfToken("client"),
    sessionHandlers.logout
);
router.post(
    "/logout-all",
    requireAllowedOrigin,
    requireCsrfToken("client"),
    clientAuthMiddleware,
    sessionHandlers.logoutAll
);

module.exports = router;
