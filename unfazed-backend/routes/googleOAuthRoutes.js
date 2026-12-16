const express = require("express");
const {
    startGoogleOAuth,
    completeGoogleOAuth
} = require("../controllers/googleOAuthController");

const router = express.Router();

router.get("/oauth/start", startGoogleOAuth);
router.get("/oauth/callback", completeGoogleOAuth);

module.exports = router;
