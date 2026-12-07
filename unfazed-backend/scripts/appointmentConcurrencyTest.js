const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const Appointment = require("../models/Appointment");
const AppointmentScheduleLock = require("../models/AppointmentScheduleLock");
const Client = require("../models/Client");
const Therapist = require("../models/Therapist");
const notificationService = require("../services/notificationService");

const originalNotifyAppointmentEvent =
    notificationService.notifyAppointmentEvent;
const notificationCalls = [];
notificationService.notifyAppointmentEvent = async (...args) => {
    notificationCalls.push(args);
};

const {
    createAppointment,
    updateAppointmentStatus,
    rescheduleAppointment
} = require("../controllers/appointmentController");

let replicaSet;

before(async () => {
    replicaSet = await MongoMemoryReplSet.create({
        replSet: {
            count: 1,
            storageEngine: "wiredTiger",
            args: ["--setParameter", "enableTestCommands=1"]
        }
    });

    const isolatedUri = replicaSet.getUri("unfazed_appointment_concurrency_test");
    assert.match(isolatedUri, /^mongodb:\/\/127\.0\.0\.1:/);
    assert.match(isolatedUri, /unfazed_appointment_concurrency_test/);
    await mongoose.connect(isolatedUri, { monitorCommands: true });
});

after(async () => {
    notificationService.notifyAppointmentEvent =
        originalNotifyAppointmentEvent;
    await mongoose.disconnect();
    if (replicaSet) await replicaSet.stop();
});

function response() {
    return {
        statusCode: null,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

function futureDate(hoursFromNow) {
    return new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
}

async function createTenant() {
    const suffix = new mongoose.Types.ObjectId().toString();
    const therapist = await Therapist.create({
        name: "Synthetic Therapist",
        email: `${suffix}@example.test`,
        passwordHash: "synthetic-password-hash",
        slug: `therapist-${suffix}`
    });
    const client = await Client.create({
        therapist: therapist._id,
        name: "Synthetic Client",
        email: `client-${suffix}@example.test`
    });
    return { therapist, client };
}

async function book(therapist, client, start, end) {
    const res = response();
    await createAppointment({
        therapistId: therapist._id,
        body: {
            clientId: client._id.toString(),
            appointmentDate: start.toISOString(),
            endDate: end.toISOString()
        }
    }, res);
    return res;
}

async function changeStatus(therapist, appointmentId, status) {
    const res = response();
    await updateAppointmentStatus({
        therapistId: therapist._id,
        params: { id: appointmentId.toString() },
        body: { status }
    }, res);
    return res;
}

async function reschedule(therapist, appointmentId, start, end) {
    const res = response();
    await rescheduleAppointment({
        therapistId: therapist._id,
        params: { id: appointmentId.toString() },
        body: {
            appointmentDate: start.toISOString(),
            endDate: end.toISOString()
        }
    }, res);
    return res;
}

beforeEach(() => {
    notificationCalls.length = 0;
});

test("simultaneous overlapping bookings create one appointment and notify once", async () => {
    const { therapist, client } = await createTenant();
    const start = futureDate(48);
    const end = new Date(start.getTime() + 60 * 60 * 1000);

    const results = await Promise.all([
        book(therapist, client, start, end),
        book(therapist, client, start, end)
    ]);

    assert.deepEqual(results.map((result) => result.statusCode).sort(), [201, 409]);
    assert.equal(await Appointment.countDocuments({ therapist: therapist._id }), 1);
    assert.equal(notificationCalls.length, 1);
    assert.equal(notificationCalls[0][1], "appointment_booked");
});

test("simultaneous reschedules cannot move different appointments into one slot", async () => {
    const { therapist, client } = await createTenant();
    const first = await Appointment.create({
        therapist: therapist._id,
        client: client._id,
        appointmentDate: futureDate(12),
        endDate: futureDate(13)
    });
    const second = await Appointment.create({
        therapist: therapist._id,
        client: client._id,
        appointmentDate: futureDate(16),
        endDate: futureDate(17)
    });
    const targetStart = futureDate(48);
    const targetEnd = new Date(targetStart.getTime() + 60 * 60 * 1000);

    const results = await Promise.all([
        reschedule(therapist, first._id, targetStart, targetEnd),
        reschedule(therapist, second._id, targetStart, targetEnd)
    ]);

    assert.deepEqual(results.map((result) => result.statusCode).sort(), [200, 409]);
    assert.equal(
        await Appointment.countDocuments({
            therapist: therapist._id,
            appointmentDate: targetStart
        }),
        1
    );
    assert.equal(
        notificationCalls.filter((call) =>
            call[1] === "appointment_rescheduled"
        ).length,
        1
    );
});

test("non-overlapping appointments for one therapist both succeed", async () => {
    const { therapist, client } = await createTenant();
    const firstStart = futureDate(48);
    const secondStart = new Date(firstStart.getTime() + 2 * 60 * 60 * 1000);

    const results = await Promise.all([
        book(
            therapist,
            client,
            firstStart,
            new Date(firstStart.getTime() + 60 * 60 * 1000)
        ),
        book(
            therapist,
            client,
            secondStart,
            new Date(secondStart.getTime() + 60 * 60 * 1000)
        )
    ]);

    assert.deepEqual(results.map((result) => result.statusCode), [201, 201]);
    assert.equal(await Appointment.countDocuments({ therapist: therapist._id }), 2);
});

test("reopening a cancelled appointment is rejected if its slot was taken", async () => {
    const { therapist, client } = await createTenant();
    const start = futureDate(48);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const cancelled = await Appointment.create({
        therapist: therapist._id,
        client: client._id,
        appointmentDate: start,
        endDate: end,
        status: "cancelled"
    });
    await Appointment.create({
        therapist: therapist._id,
        client: client._id,
        appointmentDate: start,
        endDate: end,
        status: "scheduled"
    });

    const result = await changeStatus(therapist, cancelled._id, "scheduled");

    assert.equal(result.statusCode, 409);
    assert.equal(
        (await Appointment.findById(cancelled._id)).status,
        "cancelled"
    );
});

test("reopening and booking the same cancelled slot cannot both succeed", async () => {
    const { therapist, client } = await createTenant();
    const start = futureDate(48);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const cancelled = await Appointment.create({
        therapist: therapist._id,
        client: client._id,
        appointmentDate: start,
        endDate: end,
        status: "cancelled"
    });

    const [reopenResult, bookingResult] = await Promise.all([
        changeStatus(therapist, cancelled._id, "scheduled"),
        book(therapist, client, start, end)
    ]);

    const statuses = [reopenResult.statusCode, bookingResult.statusCode]
        .sort((left, right) => left - right);
    assert.ok(
        JSON.stringify(statuses) === JSON.stringify([200, 409]) ||
        JSON.stringify(statuses) === JSON.stringify([201, 409])
    );
    assert.equal(
        await Appointment.countDocuments({
            therapist: therapist._id,
            status: { $ne: "cancelled" }
        }),
        1
    );
});

test("different therapists can book the same time concurrently", async () => {
    const first = await createTenant();
    const second = await createTenant();
    const start = futureDate(48);
    const end = new Date(start.getTime() + 60 * 60 * 1000);

    const results = await Promise.all([
        book(first.therapist, first.client, start, end),
        book(second.therapist, second.client, start, end)
    ]);

    assert.deepEqual(results.map((result) => result.statusCode), [201, 201]);
    assert.equal(await Appointment.countDocuments({ appointmentDate: start }), 2);
});

test("a therapist cannot book a client owned by another therapist", async () => {
    const first = await createTenant();
    const second = await createTenant();
    const start = futureDate(48);
    const result = await book(
        first.therapist,
        second.client,
        start,
        new Date(start.getTime() + 60 * 60 * 1000)
    );

    assert.equal(result.statusCode, 404);
    assert.equal(
        await Appointment.countDocuments({ therapist: first.therapist._id }),
        0
    );
    assert.equal(notificationCalls.length, 0);
});

test("transient transaction failure retries safely and emits one notification", async () => {
    const { therapist, client } = await createTenant();
    await AppointmentScheduleLock.updateOne(
        { _id: therapist._id },
        { $setOnInsert: { version: 0 } },
        { upsert: true }
    );

    let insertCommandAttempts = 0;
    const mongoClient = mongoose.connection.getClient();
    const onCommandStarted = (event) => {
        if (event.commandName === "insert") insertCommandAttempts += 1;
    };
    mongoClient.on("commandStarted", onCommandStarted);

    try {
        await mongoose.connection.db.admin().command({
            configureFailPoint: "failCommand",
            mode: { times: 1 },
            data: {
                failCommands: ["insert"],
                errorCode: 112,
                errorLabels: ["TransientTransactionError"]
            }
        });

        const start = futureDate(48);
        const result = await book(
            therapist,
            client,
            start,
            new Date(start.getTime() + 60 * 60 * 1000)
        );

        assert.equal(result.statusCode, 201);
        assert.equal(insertCommandAttempts, 2);
        assert.equal(
            await Appointment.countDocuments({ therapist: therapist._id }),
            1
        );
        assert.equal(notificationCalls.length, 1);
        assert.equal(notificationCalls[0][1], "appointment_booked");
    } finally {
        mongoClient.off("commandStarted", onCommandStarted);
        await mongoose.connection.db.admin().command({
            configureFailPoint: "failCommand",
            mode: "off"
        });
    }
});
