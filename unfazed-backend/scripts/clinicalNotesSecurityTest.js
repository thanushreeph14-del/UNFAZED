require("dotenv").config({ quiet: true });

const crypto = require("crypto");
const mongoose = require("mongoose");
const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");
const ClientInvitation = require("../models/ClientInvitation");
const SessionNote = require("../models/SessionNote");
const Subscription = require("../models/Subscription");
const Therapist = require("../models/Therapist");

const base = process.env.UNFAZED_API_URL || "http://127.0.0.1:5000/api";
const password = "Dummy-Test-2026!";
const stamp = crypto.randomBytes(5).toString("hex");

const results = [];
const therapistIds = [];
const clientIds = [];

async function cleanupTestData() {
    if (!process.env.MONGO_URI || !therapistIds.length) return;
    await mongoose.connect(process.env.MONGO_URI);
    const therapistObjectIds = therapistIds.map(
        (id) => new mongoose.Types.ObjectId(id)
    );
    const clientObjectIds = clientIds.map(
        (id) => new mongoose.Types.ObjectId(id)
    );

    await SessionNote.deleteMany({ therapist: { $in: therapistObjectIds } });
    await ClientAccount.deleteMany({ client: { $in: clientObjectIds } });
    await ClientInvitation.deleteMany({ therapist: { $in: therapistObjectIds } });
    await Client.deleteMany({ _id: { $in: clientObjectIds } });
    await Subscription.deleteMany({ therapist: { $in: therapistObjectIds } });
    await Therapist.deleteMany({ _id: { $in: therapistObjectIds } });
    await mongoose.disconnect();
}

async function request(method, path, body, token) {
    const headers = {
        Origin: process.env.FRONTEND_URL || "http://localhost:5173"
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const response = await fetch(`${base}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
    });

    let data = null;
    try {
        data = await response.json();
    } catch {
        data = null;
    }

    return { status: response.status, data };
}

function record(name, passed, detail = "") {
    results.push({ name, passed, detail });
    console.log(`${passed ? "PASS" : "FAIL"} - ${name}${detail ? `: ${detail}` : ""}`);
}

async function registerTherapist(label) {
    const email = `${label}-${stamp}@example.test`;
    const response = await request("POST", "/auth/register", {
        name: `Dummy ${label} ${stamp}`,
        email,
        password
    });
    return {
        email,
        token: response.data?.token,
        therapist: response.data?.therapist,
        response
    };
}

async function createClient(token, label) {
    const email = `${label}-${stamp}@example.test`;
    const response = await request("POST", "/clients", {
        name: `Dummy ${label}`,
        email,
        phone: ""
    }, token);
    if (response.data?.client?._id) clientIds.push(response.data.client._id);
    return { email, client: response.data?.client, response };
}

async function createClientAccount(token, client) {
    const invite = await request("POST", "/client-invitations", {
        clientId: client._id
    }, token);

    const invitationToken = invite.data?.invitationLink?.split("/").pop();
    const verify = await request(
        "GET",
        `/client-invitations/verify/${invitationToken}`
    );
    const register = await request("POST", "/client-auth/register", {
        token: invitationToken,
        password
    });
    const login = await request("POST", "/client-auth/login", {
        email: client.email,
        password
    });

    return {
        invitationToken,
        verify,
        register,
        login,
        token: login.data?.token
    };
}

async function main() {
    const therapistA = await registerTherapist("therapist-a");
    const therapistB = await registerTherapist("therapist-b");
    if (therapistA.therapist?.id) therapistIds.push(therapistA.therapist.id);
    if (therapistB.therapist?.id) therapistIds.push(therapistB.therapist.id);

    record(
        "Existing therapist authentication",
        therapistA.response.status === 201 &&
        therapistB.response.status === 201 &&
        Boolean(therapistA.token) &&
        Boolean(therapistB.token)
    );

    const clientA = await createClient(therapistA.token, "client-a");
    const clientB = await createClient(therapistA.token, "client-b");
    record(
        "Therapist can create disposable clients",
        clientA.response.status === 201 &&
        clientB.response.status === 201
    );

    const accountA = await createClientAccount(
        therapistA.token,
        clientA.client
    );
    const accountB = await createClientAccount(
        therapistA.token,
        clientB.client
    );

    record(
        "Existing client registration and login",
        accountA.verify.status === 200 &&
        accountA.register.status === 201 &&
        accountA.login.status === 200 &&
        accountB.login.status === 200 &&
        Boolean(accountA.token) &&
        Boolean(accountB.token)
    );

    const privateCreate = await request("POST", "/session-notes", {
        clientId: clientA.client._id,
        title: "Disposable private note",
        noteType: "private",
        templateType: "general",
        content: "Dummy private clinical note"
    }, therapistA.token);

    const privateNote = privateCreate.data?.note;
    record(
        "Therapist A creates private note",
        privateCreate.status === 201 &&
        privateNote?.noteType === "private"
    );

    const sharedCreate = await request("POST", "/session-notes", {
        clientId: clientA.client._id,
        title: "Disposable shared note",
        noteType: "shared",
        templateType: "general",
        content: "Dummy shared content"
    }, therapistA.token);

    const sharedNote = sharedCreate.data?.note;
    record(
        "Therapist A creates shared note",
        sharedCreate.status === 201 &&
        sharedNote?.noteType === "shared"
    );

    const ownList = await request(
        "GET",
        `/session-notes/client/${clientA.client._id}`,
        undefined,
        therapistA.token
    );
    record(
        "Therapist A retrieves own notes",
        ownList.status === 200 &&
        ownList.data.notes.some((note) => note._id === privateNote?._id) &&
        ownList.data.notes.some((note) => note._id === sharedNote?._id)
    );

    const ownPrivateGet = await request(
        "GET",
        `/session-notes/${privateNote?._id}`,
        undefined,
        therapistA.token
    );
    record(
        "Therapist A retrieves a specific own private note",
        ownPrivateGet.status === 200 &&
        ownPrivateGet.data.note._id === privateNote._id
    );

    const therapistBCrossPrivate = await request(
        "GET",
        `/session-notes/${privateNote?._id}`,
        undefined,
        therapistB.token
    );
    record(
        "Therapist B cannot access Therapist A note",
        therapistBCrossPrivate.status === 404
    );

    const updateContent = await request(
        "PUT",
        `/session-notes/${sharedNote?._id}`,
        { title: "Disposable shared note updated", content: "Updated dummy shared content" },
        therapistA.token
    );
    record(
        "Therapist A updates own note",
        updateContent.status === 200 &&
        updateContent.data.note.title === "Disposable shared note updated"
    );

    const clientSharedList = await request(
        "GET",
        "/client-portal/notes",
        undefined,
        accountA.token
    );
    record(
        "Client sees own shared note",
        clientSharedList.status === 200 &&
        clientSharedList.data.notes.some(
            (note) => note.title === "Disposable shared note updated"
        )
    );

    record(
        "Client cannot access private note",
        clientSharedList.status === 200 &&
        !clientSharedList.data.notes.some(
            (note) => note.title === "Disposable private note"
        )
    );

    const explicitShare = await request(
        "PATCH",
        `/session-notes/${privateNote?._id}/share`,
        undefined,
        therapistA.token
    );
    record(
        "Therapist explicitly shares a private note",
        explicitShare.status === 200 &&
        explicitShare.data.note.noteType === "shared"
    );

    const clientBList = await request(
        "GET",
        "/client-portal/notes",
        undefined,
        accountB.token
    );
    record(
        "Client cannot access another client's shared note",
        clientBList.status === 200 &&
        !clientBList.data.notes.some(
            (note) =>
                note.title === "Disposable shared note updated" ||
                note.title === "Disposable private note"
        )
    );

    const clientShareAttempt = await request(
        "PATCH",
        `/session-notes/${privateNote?._id}/share`,
        undefined,
        accountA.token
    );
    record(
        "Client cannot change private note to shared",
        clientShareAttempt.status === 403
    );

    const invalidId = await request(
        "GET",
        "/session-notes/not-an-object-id",
        undefined,
        therapistA.token
    );
    record(
        "Invalid note ID returns appropriate error",
        invalidId.status === 400
    );

    const ownershipUpdate = await request(
        "PUT",
        `/session-notes/${privateNote?._id}`,
        {
            title: "Ownership test",
            therapist: therapistB.therapist.id,
            clientId: clientB.client._id
        },
        therapistA.token
    );
    record(
        "Update cannot change note ownership",
        ownershipUpdate.status === 400
    );

    const deleteNote = await request(
        "DELETE",
        `/session-notes/${sharedNote?._id}`,
        undefined,
        therapistA.token
    );
    const deletedNoteGet = await request(
        "GET",
        `/session-notes/${sharedNote?._id}`,
        undefined,
        therapistA.token
    );
    record(
        "Therapist can delete own note",
        deleteNote.status === 200 &&
        deletedNoteGet.status === 404
    );

    const therapistProtectedCrossRole = await request(
        "GET",
        "/therapists/me",
        undefined,
        accountA.token
    );
    const clientProtectedCrossRole = await request(
        "GET",
        "/client-portal/profile",
        undefined,
        therapistA.token
    );
    record(
        "Existing cross-role authentication remains enforced",
        therapistProtectedCrossRole.status === 403 &&
        clientProtectedCrossRole.status === 403
    );

    await cleanupTestData();

    const failed = results.filter((result) => !result.passed);
    console.log(`\nClinical notes security summary: ${results.length - failed.length}/${results.length} passed`);
    if (failed.length) process.exitCode = 1;
}

main().catch((error) => {
    console.error("Clinical notes test script failed:", error.message);
    cleanupTestData()
        .catch((cleanupError) => {
            console.error("Disposable test-data cleanup failed:", cleanupError.message);
        })
        .finally(() => {
            process.exitCode = 1;
        });
});
