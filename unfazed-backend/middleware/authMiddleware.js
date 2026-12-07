const Therapist = require("../models/Therapist");
const {
    authenticateAccessToken
} = require("../services/authSessionService");

const authMiddleware = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    const match = typeof authHeader === "string"
        ? /^Bearer ([^\s]+)$/i.exec(authHeader)
        : null;
    if (!match) {
        return res.status(401).json({
            message: "Access denied. Please login first."
        });
    }

    try {
        const { decoded, session } = await authenticateAccessToken(
            match[1],
            "therapist"
        );
        const therapistExists = await Therapist.exists({
            _id: session.accountId
        });
        if (!therapistExists) {
            return res.status(401).json({
                message: "Therapist account is unavailable."
            });
        }

        req.therapistId = session.accountId;
        req.authSession = session;
        req.authRole = decoded.role;
        return next();
    } catch (error) {
        if (error.code === "ROLE_MISMATCH") {
            return res.status(403).json({
                message: "Therapist access only"
            });
        }
        if (
            error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError" ||
            error.code === "INVALID_TOKEN" ||
            error.code === "SESSION_UNAVAILABLE" ||
            error.code === "SESSION_IDENTITY_MISMATCH"
        ) {
            return res.status(401).json({
                message: "Invalid, expired, or revoked token"
            });
        }

        console.error("Therapist authentication failed:", {
            name: error.name || "Error",
            code: error.code || "UNKNOWN"
        });
        return res.status(500).json({
            message: "Authentication failed"
        });
    }
};

module.exports = authMiddleware;
