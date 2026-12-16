import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

const TOKEN = "a".repeat(64);
const LOGIN_PATHS = {
    therapist: "/login",
    client: "/client-login"
};
const RESET_PATHS = {
    therapist: "/reset-password",
    client: "/client-reset-password"
};
const GLOBAL_NAMES = [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Event",
    "MouseEvent",
    "Node",
    "getComputedStyle",
    "IS_REACT_ACT_ENVIRONMENT"
];
let vite;
let resetPages;

before(async () => {
    vite = await createServer({
        appType: "custom",
        logLevel: "silent",
        server: { middlewareMode: true }
    });
    resetPages = await vite.ssrLoadModule(
        "/src/pages/PasswordRecoveryPages.jsx"
    );
});

after(async () => {
    await vite?.close();
});

function installDomGlobals(dom) {
    const previous = new Map(
        GLOBAL_NAMES.map((name) => [
            name,
            Object.getOwnPropertyDescriptor(globalThis, name)
        ])
    );
    const values = {
        window: dom.window,
        document: dom.window.document,
        navigator: dom.window.navigator,
        HTMLElement: dom.window.HTMLElement,
        Event: dom.window.Event,
        MouseEvent: dom.window.MouseEvent,
        Node: dom.window.Node,
        getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
        IS_REACT_ACT_ENVIRONMENT: true
    };

    for (const [name, value] of Object.entries(values)) {
        Object.defineProperty(globalThis, name, {
            configurable: true,
            value,
            writable: true
        });
    }

    return () => {
        for (const [name, descriptor] of previous) {
            if (descriptor) {
                Object.defineProperty(globalThis, name, descriptor);
            } else {
                delete globalThis[name];
            }
        }
    };
}

async function submitResetForm(role, fetchResponse) {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
        pretendToBeVisual: true,
        url: `http://localhost${RESET_PATHS[role]}#token=${TOKEN}`
    });
    const restoreGlobals = installDomGlobals(dom);
    const [{ default: React, act }, { createRoot }, { MemoryRouter }] =
        await Promise.all([
            import("react"),
            import("react-dom/client"),
            import("react-router-dom")
        ]);
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = async () => {
        fetchCalls += 1;
        if (fetchResponse instanceof Error) throw fetchResponse;
        return fetchResponse;
    };

    try {
        const Component = role === "therapist"
            ? resetPages.TherapistResetPassword
            : resetPages.ClientResetPassword;
        await act(async () => {
            root.render(React.createElement(
                MemoryRouter,
                null,
                React.createElement(Component)
            ));
        });

        const inputs = container.querySelectorAll('input[type="password"]');
        const setValue = Object.getOwnPropertyDescriptor(
            dom.window.HTMLInputElement.prototype,
            "value"
        ).set;
        await act(async () => {
            for (const input of inputs) {
                setValue.call(input, "Synthetic-password-123");
                input.dispatchEvent(new dom.window.Event("input", {
                    bubbles: true
                }));
                input.dispatchEvent(new dom.window.Event("change", {
                    bubbles: true
                }));
            }
        });
        await act(async () => {
            container.querySelector("form").dispatchEvent(
                new dom.window.Event("submit", {
                    bubbles: true,
                    cancelable: true
                })
            );
            await new Promise((resolve) => setImmediate(resolve));
        });

        const successLink = container.querySelector(
            ".password-recovery-complete a"
        );
        return {
            text: container.textContent,
            invalidPanel: Boolean(
                container.querySelector(".password-recovery-invalid")
            ),
            linkText: successLink?.textContent.trim().replace(/\s+/g, " "),
            linkHref: successLink?.getAttribute("href"),
            fetchCalls,
            hash: dom.window.location.hash
        };
    } finally {
        globalThis.fetch = originalFetch;
        await act(async () => root.unmount());
        dom.window.close();
        restoreGlobals();
    }
}

function successResponse() {
    return new Response(
        JSON.stringify({ message: "Backend success response" }),
        { headers: { "Content-Type": "application/json" } }
    );
}

test("therapist reset shows success after the token fragment is removed", async () => {
    const result = await submitResetForm("therapist", successResponse());

    assert.match(result.text, /Your password has been updated successfully!/);
    assert.match(result.text, /You can now sign in using your new password\./);
    assert.equal(result.invalidPanel, false);
    assert.equal(result.linkText, "Go to Therapist Login");
    assert.equal(result.linkHref, LOGIN_PATHS.therapist);
    assert.equal(result.fetchCalls, 1);
    assert.equal(result.hash, "");
});

test("client reset shows success after the token fragment is removed", async () => {
    const result = await submitResetForm("client", successResponse());

    assert.match(result.text, /Your password has been updated successfully!/);
    assert.match(result.text, /You can now sign in using your new password\./);
    assert.equal(result.invalidPanel, false);
    assert.equal(result.linkText, "Go to Client Login");
    assert.equal(result.linkHref, LOGIN_PATHS.client);
    assert.equal(result.fetchCalls, 1);
    assert.equal(result.hash, "");
});

test("failed reset requests still show the backend invalid-link message", async () => {
    const response = new Response(
        JSON.stringify({
            message: "This password reset link is invalid or expired."
        }),
        {
            status: 400,
            headers: { "Content-Type": "application/json" }
        }
    );
    const result = await submitResetForm("therapist", response);

    assert.match(result.text, /This password reset link is invalid or expired\./);
    assert.doesNotMatch(result.text, /Your password has been updated successfully!/);
    assert.equal(result.fetchCalls, 1);
});

test("network failures remain visible on the reset form", async () => {
    const result = await submitResetForm(
        "client",
        new TypeError("Network request failed")
    );

    assert.match(result.text, /Network request failed/);
    assert.doesNotMatch(result.text, /Your password has been updated successfully!/);
    assert.equal(result.fetchCalls, 1);
});
