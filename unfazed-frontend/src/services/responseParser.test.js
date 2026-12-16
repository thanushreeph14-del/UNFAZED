import assert from "node:assert/strict";
import test from "node:test";

import { parseJsonResponse } from "./responseParser.js";

test("parses a successful JSON response", async () => {
    const response = new Response(
        JSON.stringify({ token: "test-token" }),
        { headers: { "Content-Type": "application/json" } }
    );

    assert.deepEqual(await parseJsonResponse(response), {
        token: "test-token"
    });
});

test("preserves backend JSON error messages and status", async () => {
    const response = new Response(
        JSON.stringify({ message: "Invalid email or password" }),
        {
            status: 401,
            headers: { "Content-Type": "application/json" }
        }
    );

    await assert.rejects(
        parseJsonResponse(response, "Unable to log in"),
        (error) => {
            assert.equal(error.message, "Invalid email or password");
            assert.equal(error.status, 401);
            return true;
        }
    );
});

test("rejects an empty successful response", async () => {
    await assert.rejects(
        parseJsonResponse(new Response(null), "Unable to log in"),
        /empty response/
    );
});

test("allows an explicitly permitted empty response", async () => {
    assert.equal(
        await parseJsonResponse(
            new Response(null),
            "Unable to log out",
            { allowEmpty: true }
        ),
        null
    );
});

test("reports an empty error response with its HTTP status", async () => {
    await assert.rejects(
        parseJsonResponse(
            new Response(null, { status: 502 }),
            "Unable to log in"
        ),
        (error) => {
            assert.match(error.message, /Unable to log in \(HTTP 502\)/);
            assert.equal(error.status, 502);
            return true;
        }
    );
});

test("reports malformed JSON in a successful response", async () => {
    await assert.rejects(
        parseJsonResponse(new Response("{", { status: 200 })),
        /invalid response/
    );
});

test("uses a useful fallback for a non-JSON error response", async () => {
    const response = new Response("<html>Unavailable</html>", {
        status: 503,
        headers: { "Content-Type": "text/html" }
    });

    await assert.rejects(
        parseJsonResponse(response, "Unable to log in"),
        (error) => {
            assert.equal(error.message, "Unable to log in (HTTP 503)");
            assert.equal(error.status, 503);
            return true;
        }
    );
});

test("preserves a short plain-text error response", async () => {
    const response = new Response("Service unavailable", {
        status: 503,
        headers: { "Content-Type": "text/plain" }
    });

    await assert.rejects(
        parseJsonResponse(response, "Unable to log in"),
        /Service unavailable/
    );
});
