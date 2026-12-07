const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const AuthSession = require("../models/AuthSession");
const { disconnectSession } = require("./realtimeService");

const ACCESS_TOKEN_TTL_DEFAULT = 900;
const REFRESH_TOKEN_TTL_DAYS_DEFAULT = 30;
const JWT_ISSUER_DEFAULT = "unfazed-api";
const JWT_AUDIENCE_DEFAULT = "unfazed-web";

function positiveInteger(environment, key, fallback, minimum, maximum) {
    const raw = environment[key];
    if (raw === undefined || raw === "") return fallback;

    const value = Number(raw);
    if (
        !Number.isSafeInteger(value) ||
        value < minimum ||
        value > maximum
    ) {
        throw new Error(
            `${key} must be an integer between ${minimum} and ${maximum}.`
        );
    }
    return value;
}

function getAuthConfiguration(environment = process.env) {
    const sameSite = (
        environment.AUTH_COOKIE_SAME_SITE || "lax"
    ).toLowerCase();
    if (!["strict", "lax", "none"].includes(sameSite)) {
        throw new Error("AUTH_COOKIE_SAME_SITE must be strict, lax, or none.");
    }

    const secure = environment.NODE_ENV === "production" || sameSite === "none";
    if (sameSite === "none" && !secure) {
        throw new Error("SameSite=None cookies require Secure.");
    }

    return {
        accessTokenTtlSeconds: positiveInteger(
            environment,
            "AUTH_ACCESS_TOKEN_TTL_SECONDS",
            ACCESS_TOKEN_TTL_DEFAULT,
            300,
            3600
        ),
        refreshTokenTtlDays: positiveInteger(
            environment,
            "AUTH_REFRESH_TOKEN_TTL_DAYS",
            REFRESH_TOKEN_TTL_DAYS_DEFAULT,
            1,
            30
        ),
        issuer: environment.AUTH_JWT_ISSUER || JWT_ISSUER_DEFAULT,
        audience: environment.AUTH_JWT_AUDIENCE || JWT_AUDIENCE_DEFAULT,
        sameSite,
        secure
    };
}

function hashRefreshToken(refreshToken) {
    return crypto
        .createHash("sha256")
        .update(refreshToken)
        .digest("hex");
}

function cookieNames(role) {
    if (role === "therapist") {
        return {
            refresh: "unfazed_therapist_refresh",
            csrf: "unfazed_therapist_csrf",
            path: "/api/auth"
        };
    }
    if (role === "client") {
        return {
            refresh: "unfazed_client_refresh",
            csrf: "unfazed_client_csrf",
            path: "/api/client-auth"
        };
    }
    throw new Error("Invalid authentication role.");
}

function appendCookie(res, name, value, options) {
    const config = getAuthConfiguration();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    const attributes = [
        `${name}=${encodeURIComponent(value)}`,
        `Path=${options.path}`,
        `SameSite=${config.sameSite}`,
        `Max-Age=${options.maxAge}`
    ];
    if (options.expires) {
        attributes.push(`Expires=${options.expires.toUTCString()}`);
    }
    if (options.httpOnly) attributes.push("HttpOnly");
    if (config.secure) attributes.push("Secure");

    const current = res.getHeader("Set-Cookie");
    const cookies = current
        ? Array.isArray(current) ? current : [current]
        : [];
    cookies.push(attributes.join("; "));
    res.setHeader("Set-Cookie", cookies);
}

function setSessionCookies(res, role, refreshToken, expiresAt, csrfToken) {
    const names = cookieNames(role);
    const maxAge = Math.max(
        0,
        Math.floor((expiresAt.getTime() - Date.now()) / 1000)
    );
    appendCookie(res, names.refresh, refreshToken, {
        path: names.path,
        maxAge,
        expires: expiresAt,
        httpOnly: true
    });
    appendCookie(res, names.csrf, csrfToken, {
        path: "/",
        maxAge,
        expires: expiresAt,
        httpOnly: false
    });
}

function setCsrfCookie(res, role, csrfToken, expiresAt) {
    const names = cookieNames(role);
    appendCookie(res, names.csrf, csrfToken, {
        path: "/",
        maxAge: Math.max(
            0,
            Math.floor((expiresAt.getTime() - Date.now()) / 1000)
        ),
        expires: expiresAt,
        httpOnly: false
    });
}

function clearSessionCookies(res, role) {
    const names = cookieNames(role);
    const expiredAt = new Date(0);
    appendCookie(res, names.refresh, "", {
        path: names.path,
        maxAge: 0,
        expires: expiredAt,
        httpOnly: true
    });
    appendCookie(res, names.csrf, "", {
        path: "/",
        maxAge: 0,
        expires: expiredAt,
        httpOnly: false
    });
}

function readCookie(req, name) {
    const cookieHeader = req.headers?.cookie;
    if (typeof cookieHeader !== "string") return null;

    for (const part of cookieHeader.split(";")) {
        const separator = part.indexOf("=");
        if (separator < 0) continue;
        if (part.slice(0, separator).trim() !== name) continue;
        try {
            return decodeURIComponent(part.slice(separator + 1).trim());
        } catch {
            return null;
        }
    }
    return null;
}

function createCsrfToken() {
    return crypto.randomBytes(32).toString("base64url");
}

function isCsrfTokenValid(req, role) {
    const names = cookieNames(role);
    const cookieToken = readCookie(req, names.csrf);
    const headerToken = req.get("X-CSRF-Token");
    if (
        typeof cookieToken !== "string" ||
        typeof headerToken !== "string" ||
        !/^[A-Za-z0-9_-]{43}$/.test(cookieToken) ||
        !/^[A-Za-z0-9_-]{43}$/.test(headerToken)
    ) {
        return false;
    }

    const cookieBytes = Buffer.from(cookieToken);
    const headerBytes = Buffer.from(headerToken);
    return cookieBytes.length === headerBytes.length &&
        crypto.timingSafeEqual(cookieBytes, headerBytes);
}

function signAccessToken(session) {
    const config = getAuthConfiguration();
    const claims = {
        role: session.role,
        sid: session._id.toString(),
        tokenUse: "access"
    };
    if (session.role === "therapist") {
        claims.id = session.accountId.toString();
    } else {
        claims.clientAccountId = session.accountId.toString();
        claims.clientId = session.clientId.toString();
        claims.therapistId = session.therapistId.toString();
    }

    const token = jwt.sign(claims, process.env.JWT_SECRET, {
        algorithm: "HS256",
        expiresIn: config.accessTokenTtlSeconds,
        issuer: config.issuer,
        audience: config.audience,
        subject: session.accountId.toString()
    });
    return {
        token,
        expiresIn: config.accessTokenTtlSeconds
    };
}

async function createLoginSession(res, identity) {
    const created = await createAuthSession(identity);
    const access = signAccessToken(created.session);
    const csrfToken = createCsrfToken();
    setSessionCookies(
        res,
        identity.role,
        created.refreshToken,
        created.expiresAt,
        csrfToken
    );
    return { ...access, csrfToken };
}

async function createAuthSession({
    role,
    accountId,
    clientId = null,
    therapistId = null
}) {
    if (
        !["therapist", "client"].includes(role) ||
        !mongoose.Types.ObjectId.isValid(accountId) ||
        (role === "client" &&
            (!mongoose.Types.ObjectId.isValid(clientId) ||
                !mongoose.Types.ObjectId.isValid(therapistId)))
    ) {
        throw new Error("Invalid authentication session identity.");
    }

    const config = getAuthConfiguration();
    const sessionId = new mongoose.Types.ObjectId();
    const refreshToken =
        `${sessionId.toString()}.${crypto.randomBytes(32).toString("base64url")}`;
    const expiresAt = new Date(
        Date.now() + config.refreshTokenTtlDays * 24 * 60 * 60 * 1000
    );
    const session = await AuthSession.create({
        _id: sessionId,
        role,
        accountId,
        clientId,
        therapistId,
        refreshTokenHash: hashRefreshToken(refreshToken),
        expiresAt
    });

    return { session, refreshToken, expiresAt };
}

function parseRefreshToken(refreshToken) {
    if (typeof refreshToken !== "string") return null;
    const match = /^([a-f0-9]{24})\.([A-Za-z0-9_-]{43})$/i.exec(
        refreshToken
    );
    return match
        ? { sessionId: match[1], hash: hashRefreshToken(refreshToken) }
        : null;
}

async function findActiveRefreshSession(role, refreshToken) {
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) return null;
    const session = await AuthSession.findOne({
        _id: parsed.sessionId,
        role,
        refreshTokenHash: parsed.hash,
        revokedAt: null,
        expiresAt: { $gt: new Date() }
    });
    return session;
}

async function rotateRefreshToken(role, refreshToken) {
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) return { status: "invalid" };

    const now = new Date();
    const session = await AuthSession.findOne({
        _id: parsed.sessionId,
        role
    }).select("+refreshTokenHash +usedRefreshTokenHashes");

    if (!session) return { status: "invalid" };
    if (session.revokedAt || session.expiresAt <= now) {
        return { status: "invalid", session };
    }

    const nextRefreshToken =
        `${session._id.toString()}.${crypto.randomBytes(32).toString("base64url")}`;
    const nextHash = hashRefreshToken(nextRefreshToken);
    const rotated = await AuthSession.findOneAndUpdate(
        {
            _id: session._id,
            role,
            refreshTokenHash: parsed.hash,
            revokedAt: null,
            expiresAt: { $gt: now }
        },
        {
            $set: {
                refreshTokenHash: nextHash,
                lastUsedAt: now
            },
            $push: {
                usedRefreshTokenHashes: {
                    hash: parsed.hash,
                    rotatedAt: now
                }
            }
        },
        { returnDocument: "after", runValidators: true }
    ).select("+refreshTokenHash +usedRefreshTokenHashes");

    if (!rotated) {
        const latest = await AuthSession.findById(session._id)
            .select("+usedRefreshTokenHashes");
        const wasRotated = latest?.usedRefreshTokenHashes?.some(
            (entry) => entry.hash === parsed.hash
        );
        if (wasRotated && latest && !latest.revokedAt) {
            await AuthSession.updateOne(
                { _id: latest._id, revokedAt: null },
                {
                    $set: { revokedAt: now, refreshTokenHash: null }
                }
            );
            disconnectSession(latest._id.toString());
            return { status: "reused", session: latest };
        }
        return { status: "invalid", session: latest };
    }

    return {
        status: "rotated",
        session: rotated,
        refreshToken: nextRefreshToken,
        expiresAt: rotated.expiresAt
    };
}

async function revokeRefreshToken(role, refreshToken) {
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) return false;
    const session = await AuthSession.findOne({
        _id: parsed.sessionId,
        role,
        revokedAt: null
    }).select("+refreshTokenHash +usedRefreshTokenHashes");
    if (!session) return false;

    const isCurrent = session.refreshTokenHash === parsed.hash;
    const wasRotated = session.usedRefreshTokenHashes?.some(
        (entry) => entry.hash === parsed.hash
    );
    if (!isCurrent && !wasRotated) return false;
    return revokeSession(session._id, role);
}

async function authenticateAccessToken(token, expectedRole) {
    const config = getAuthConfiguration();
    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
        algorithms: ["HS256"],
        issuer: config.issuer,
        audience: config.audience
    });
    if (
        decoded.tokenUse !== "access" ||
        !["therapist", "client"].includes(decoded.role) ||
        (expectedRole && decoded.role !== expectedRole) ||
        !mongoose.Types.ObjectId.isValid(decoded.sid)
    ) {
        const error = new Error(
            expectedRole && decoded.role !== expectedRole
                ? "ROLE_MISMATCH"
                : "INVALID_TOKEN"
        );
        error.code = expectedRole && decoded.role !== expectedRole
            ? "ROLE_MISMATCH"
            : "INVALID_TOKEN";
        throw error;
    }

    const session = await AuthSession.findOne({
        _id: decoded.sid,
        role: decoded.role,
        accountId: decoded.sub,
        revokedAt: null,
        expiresAt: { $gt: new Date() }
    });
    if (!session) {
        const error = new Error("SESSION_UNAVAILABLE");
        error.code = "SESSION_UNAVAILABLE";
        throw error;
    }

    if (
        (decoded.role === "therapist" &&
            decoded.id !== session.accountId.toString()) ||
        (decoded.role === "client" &&
            (
                decoded.clientAccountId !== session.accountId.toString() ||
                decoded.clientId !== session.clientId?.toString() ||
                decoded.therapistId !== session.therapistId?.toString()
            ))
    ) {
        const error = new Error("SESSION_IDENTITY_MISMATCH");
        error.code = "SESSION_IDENTITY_MISMATCH";
        throw error;
    }

    return { decoded, session };
}

async function revokeSession(sessionId, role) {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) return false;
    const result = await AuthSession.updateOne(
        { _id: sessionId, role, revokedAt: null },
        {
            $set: {
                revokedAt: new Date(),
                refreshTokenHash: null
            }
        }
    );
    if (result.modifiedCount > 0) disconnectSession(sessionId.toString());
    return result.modifiedCount > 0;
}

async function revokeAllSessions(role, accountId) {
    const sessions = await AuthSession.find({
        role,
        accountId,
        revokedAt: null
    }).select("_id");
    const now = new Date();
    await AuthSession.updateMany(
        { role, accountId, revokedAt: null },
        {
            $set: {
                revokedAt: now,
                refreshTokenHash: null
            }
        }
    );
    for (const session of sessions) {
        disconnectSession(session._id.toString());
    }
    return sessions.length;
}

module.exports = {
    ACCESS_TOKEN_TTL_DEFAULT,
    REFRESH_TOKEN_TTL_DAYS_DEFAULT,
    getAuthConfiguration,
    cookieNames,
    setSessionCookies,
    setCsrfCookie,
    clearSessionCookies,
    readCookie,
    createCsrfToken,
    isCsrfTokenValid,
    signAccessToken,
    createAuthSession,
    createLoginSession,
    rotateRefreshToken,
    findActiveRefreshSession,
    revokeRefreshToken,
    authenticateAccessToken,
    revokeSession,
    revokeAllSessions
};
