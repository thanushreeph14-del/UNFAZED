const DEVELOPMENT_ORIGIN = "http://localhost:5173";

function getAllowedOrigins(environment = process.env) {
    const configuredOrigins =
        environment.CORS_ALLOWED_ORIGINS ||
        environment.FRONTEND_URL ||
        (environment.NODE_ENV === "production" ? "" : DEVELOPMENT_ORIGIN);
    const origins = configuredOrigins
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
        .map((value) => {
            let url;
            try {
                url = new URL(value);
            } catch {
                throw new Error("CORS origins must be valid HTTP or HTTPS URLs.");
            }
            if (!["http:", "https:"].includes(url.protocol)) {
                throw new Error("CORS origins must use HTTP or HTTPS.");
            }
            return url.origin;
        });

    if (environment.NODE_ENV === "production" && origins.length === 0) {
        throw new Error(
            "Set CORS_ALLOWED_ORIGINS or FRONTEND_URL in production."
        );
    }

    return [...new Set(origins)];
}

function isAllowedOrigin(origin, allowedOrigins) {
    return !origin || allowedOrigins.includes(origin);
}

module.exports = {
    getAllowedOrigins,
    isAllowedOrigin
};
