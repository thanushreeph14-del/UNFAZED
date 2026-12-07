const { getAuthConfiguration } = require("../services/authSessionService");

function validateRuntimeEnvironment(environment = process.env) {
    const missing = ["MONGO_URI", "JWT_SECRET"].filter(
        (key) => typeof environment[key] !== "string" || !environment[key].trim()
    );
    if (missing.length > 0) {
        throw new Error(
            `Missing required environment variables: ${missing.join(", ")}`
        );
    }

    const jwtSecret = environment.JWT_SECRET.trim();
    if (
        environment.NODE_ENV === "production" &&
        (
            jwtSecret.length < 32 ||
            jwtSecret === "replace_with_a_long_random_secret"
        )
    ) {
        throw new Error(
            "JWT_SECRET must be a non-placeholder value of at least 32 characters in production."
        );
    }

    getAuthConfiguration(environment);
}

module.exports = { validateRuntimeEnvironment };
