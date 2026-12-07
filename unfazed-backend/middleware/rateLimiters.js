const { rateLimit } = require("express-rate-limit");
const { RedisStore } = require("rate-limit-redis");
const { createClient } = require("redis");

const LIMIT_DEFINITIONS = [
    {
        name: "therapistRegistration",
        environmentKey: "RATE_LIMIT_THERAPIST_REGISTER_MAX",
        defaultLimit: 3,
        message: "Too many registration attempts. Please try again later."
    },
    {
        name: "therapistLogin",
        environmentKey: "RATE_LIMIT_THERAPIST_LOGIN_MAX",
        defaultLimit: 5,
        message: "Too many login attempts. Please try again later."
    },
    {
        name: "clientRegistration",
        environmentKey: "RATE_LIMIT_CLIENT_REGISTER_MAX",
        defaultLimit: 3,
        message: "Too many registration attempts. Please try again later."
    },
    {
        name: "clientLogin",
        environmentKey: "RATE_LIMIT_CLIENT_LOGIN_MAX",
        defaultLimit: 5,
        message: "Too many login attempts. Please try again later."
    },
    {
        name: "therapistPasswordResetRequest",
        environmentKey: "RATE_LIMIT_THERAPIST_PASSWORD_RESET_REQUEST_MAX",
        defaultLimit: 5,
        message: "Too many password recovery requests. Please try again later."
    },
    {
        name: "therapistPasswordResetSubmit",
        environmentKey: "RATE_LIMIT_THERAPIST_PASSWORD_RESET_SUBMIT_MAX",
        defaultLimit: 10,
        message: "Too many password reset attempts. Please try again later."
    },
    {
        name: "clientPasswordResetRequest",
        environmentKey: "RATE_LIMIT_CLIENT_PASSWORD_RESET_REQUEST_MAX",
        defaultLimit: 5,
        message: "Too many password recovery requests. Please try again later."
    },
    {
        name: "clientPasswordResetSubmit",
        environmentKey: "RATE_LIMIT_CLIENT_PASSWORD_RESET_SUBMIT_MAX",
        defaultLimit: 10,
        message: "Too many password reset attempts. Please try again later."
    },
    {
        name: "publicEnquiry",
        environmentKey: "RATE_LIMIT_PUBLIC_ENQUIRY_MAX",
        defaultLimit: 5,
        message: "Too many enquiry submissions. Please try again later."
    },
    {
        name: "invitationVerification",
        environmentKey: "RATE_LIMIT_INVITATION_VERIFY_MAX",
        defaultLimit: 10,
        message: "Too many invitation verification attempts. Please try again later."
    }
];

let activeLimiters = null;
let redisClient = null;

function canUseMemoryStore(environment) {
    return ["development", "test"].includes(environment.NODE_ENV);
}

function positiveInteger(environment, key, fallback) {
    const value = environment[key];
    if (value === undefined || value === "") return fallback;

    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
        throw new Error(`${key} must be a positive integer.`);
    }
    return parsed;
}

async function sendRedisCommand(client, args) {
    try {
        return await client.sendCommand(args);
    } catch (error) {
        const safeError = new Error("Redis rate-limit command failed");
        safeError.name = "RateLimitRedisCommandError";
        safeError.code = typeof error?.code === "string" &&
            /^[A-Za-z0-9_-]{1,32}$/.test(error.code)
            ? error.code
            : "UNKNOWN";
        throw safeError;
    }
}

function createLimiters(environment, storeFactory) {
    const windowMs = positiveInteger(
        environment,
        "RATE_LIMIT_WINDOW_MS",
        15 * 60 * 1000
    );

    return Object.fromEntries(LIMIT_DEFINITIONS.map((definition) => {
        const options = {
            windowMs,
            limit: positiveInteger(
                environment,
                definition.environmentKey,
                definition.defaultLimit
            ),
            standardHeaders: "draft-8",
            legacyHeaders: false,
            passOnStoreError: false,
            handler: (req, res) => {
                res.status(429).json({ message: definition.message });
            }
        };
        if (storeFactory) options.store = storeFactory(definition.name);
        return [definition.name, rateLimit(options)];
    }));
}

function middlewareFor(name) {
    if (!LIMIT_DEFINITIONS.some((definition) => definition.name === name)) {
        throw new Error(`Unknown rate-limit category: ${name}`);
    }

    return (req, res, next) => {
        if (!activeLimiters) {
            return res.status(503).json({
                message: "Request protection is temporarily unavailable."
            });
        }

        let storeErrorHandled = false;
        const handleStoreError = (error) => {
            if (!error) return next();
            if (storeErrorHandled) return undefined;
            storeErrorHandled = true;
            console.error("Rate-limit store unavailable:", {
                category: name,
                name: error.name || "Error",
                code: error.code || "UNKNOWN"
            });
            if (res.headersSent) return next(error);
            return res.status(503).json({
                message: "Service temporarily unavailable. Please try again later."
            });
        };

        try {
            const result = activeLimiters[name](req, res, handleStoreError);
            if (result && typeof result.catch === "function") {
                result.catch(handleStoreError);
            }
            return result;
        } catch (error) {
            return handleStoreError(error);
        }
    };
}

function makeRedisClient(environment, clientFactory) {
    const connectTimeout = positiveInteger(
        environment,
        "RATE_LIMIT_REDIS_CONNECT_TIMEOUT_MS",
        3000
    );
    const maxRetries = positiveInteger(
        environment,
        "RATE_LIMIT_REDIS_MAX_RETRIES",
        2
    );

    return clientFactory({
        url: environment.RATE_LIMIT_REDIS_URL,
        socket: {
            connectTimeout,
            reconnectStrategy: (retries) => {
                if (retries >= maxRetries) {
                    return new Error("Rate-limit Redis connection failed");
                }
                return Math.min(100 * (2 ** retries), 1000);
            }
        }
    });
}

async function initializeRateLimiters({
    environment = process.env,
    clientFactory = createClient,
    logger = console
} = {}) {
    await closeRateLimiters();

    const redisUrl = environment.RATE_LIMIT_REDIS_URL?.trim();
    if (!redisUrl) {
        if (!canUseMemoryStore(environment)) {
            const error = new Error(
                "RATE_LIMIT_REDIS_URL is required outside development and test."
            );
            error.code = "RATE_LIMIT_REDIS_REQUIRED";
            throw error;
        }

        activeLimiters = createLimiters(environment);
        logger.warn(
            "Rate limiting is using a per-process memory store; configure Redis for shared development state."
        );
        return { store: "memory" };
    }

    let client;
    try {
        client = makeRedisClient(environment, clientFactory);
        client.on("error", () => {
            logger.error("Rate-limit Redis client error.");
        });
        await client.connect();

        activeLimiters = createLimiters(environment, (name) =>
            new RedisStore({
                prefix: `unfazed:rate-limit:${name}:`,
                sendCommand: (...args) => sendRedisCommand(client, args)
            })
        );
        redisClient = client;
        return { store: "redis" };
    } catch (error) {
        if (client && typeof client.destroy === "function") client.destroy();

        if (!canUseMemoryStore(environment)) {
            const initializationError = new Error(
                "Redis-backed rate limiting could not be initialized."
            );
            initializationError.code = "RATE_LIMIT_REDIS_UNAVAILABLE";
            throw initializationError;
        }

        activeLimiters = createLimiters(environment);
        logger.warn(
            "Rate-limit Redis is unavailable; using the development-only per-process memory store."
        );
        return { store: "memory" };
    }
}

async function closeRateLimiters() {
    const client = redisClient;
    redisClient = null;
    activeLimiters = null;
    if (!client) return;

    if (typeof client.quit === "function" && client.isOpen) {
        await client.quit();
    } else if (typeof client.destroy === "function") {
        client.destroy();
    }
}

module.exports = {
    initializeRateLimiters,
    closeRateLimiters,
    middlewareFor
};
