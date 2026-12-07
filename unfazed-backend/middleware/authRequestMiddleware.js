const {
    getAllowedOrigins,
    isAllowedOrigin
} = require("../config/cors");
const {
    isCsrfTokenValid
} = require("../services/authSessionService");

function requireAllowedOrigin(req, res, next) {
    const origin = req.get("Origin");
    if (!origin || !isAllowedOrigin(origin, getAllowedOrigins())) {
        return res.status(403).json({
            message: "Request origin is not allowed."
        });
    }
    return next();
}

function requireCsrfToken(role) {
    return (req, res, next) => {
        if (!isCsrfTokenValid(req, role)) {
            return res.status(403).json({
                message: "Request could not be verified. Please reload and try again."
            });
        }
        return next();
    };
}

module.exports = {
    requireAllowedOrigin,
    requireCsrfToken
};
