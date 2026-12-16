
const Availability = require("../models/Availability");

// ==========================================
// GET MY AVAILABILITY
// ==========================================

const getMyAvailability = async (req, res) => {
    try {
        let availability = await Availability.findOne({
            therapist: req.therapistId
        });

        if (!availability) {
            availability = await Availability.create({
                therapist: req.therapistId,
                timezone: "Asia/Kolkata",
                weeklySchedule: [
                    { dayOfWeek: 0, isAvailable: false },
                    { dayOfWeek: 1, isAvailable: true, startTime: "09:00", endTime: "17:00" },
                    { dayOfWeek: 2, isAvailable: true, startTime: "09:00", endTime: "17:00" },
                    { dayOfWeek: 3, isAvailable: true, startTime: "09:00", endTime: "17:00" },
                    { dayOfWeek: 4, isAvailable: true, startTime: "09:00", endTime: "17:00" },
                    { dayOfWeek: 5, isAvailable: true, startTime: "09:00", endTime: "17:00" },
                    { dayOfWeek: 6, isAvailable: false }
                ]
            });
        }

        return res.status(200).json({
            message: "Availability fetched successfully",
            availability
        });

    } catch (error) {
        console.error("Get availability error:", error);

        return res.status(500).json({
            message: "Failed to fetch availability"
        });
    }
};

// ==========================================
// UPDATE MY AVAILABILITY
// ==========================================

const updateMyAvailability = async (req, res) => {
    try {
        const {
            timezone,
            weeklySchedule,
            sessionDurations,
            bufferMinutes
        } = req.body;

        if (
            !Array.isArray(weeklySchedule) ||
            weeklySchedule.length !== 7
        ) {
            return res.status(400).json({
                message: "Weekly schedule must contain all 7 days"
            });
        }

        const validDays = new Set();

        for (const day of weeklySchedule) {
            if (
                !Number.isInteger(day.dayOfWeek) ||
                day.dayOfWeek < 0 ||
                day.dayOfWeek > 6 ||
                validDays.has(day.dayOfWeek)
            ) {
                return res.status(400).json({
                    message: "Invalid or duplicate day in weekly schedule"
                });
            }

            validDays.add(day.dayOfWeek);

            if (typeof day.isAvailable !== "boolean") {
                return res.status(400).json({
                    message: "Each day must specify availability"
                });
            }

            if (day.isAvailable) {
                const validTime = (value) =>
                    typeof value === "string" &&
                    /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

                if (
                    !validTime(day.startTime) ||
                    !validTime(day.endTime) ||
                    day.startTime >= day.endTime
                ) {
                    return res.status(400).json({
                        message: "Please provide valid working hours"
                    });
                }
            }
        }

        const allowedDurations = [30, 45, 60, 90];

        if (
            !Array.isArray(sessionDurations) ||
            sessionDurations.length === 0 ||
            sessionDurations.some(
                duration => !allowedDurations.includes(duration)
            )
        ) {
            return res.status(400).json({
                message: "Invalid session durations"
            });
        }

        if (
            !Number.isInteger(bufferMinutes) ||
            bufferMinutes < 0 ||
            bufferMinutes > 120
        ) {
            return res.status(400).json({
                message: "Buffer must be between 0 and 120 minutes"
            });
        }

        const selectedTimezone =
            timezone || "Asia/Kolkata";

        try {
            new Intl.DateTimeFormat("en-US", {
                timeZone: selectedTimezone
            }).format(new Date());
        } catch {
            return res.status(400).json({
                message: "Invalid timezone"
            });
        }

        const availability = await Availability.findOneAndUpdate(
            {
                therapist: req.therapistId
            },
            {
                $set: {
                    timezone: selectedTimezone,
                    weeklySchedule,
                    sessionDurations,
                    bufferMinutes
                }
            },
            {
                returnDocument: "after",
                upsert: true,
                runValidators: true,
                setDefaultsOnInsert: true
            }
        );

        return res.status(200).json({
            message: "Availability updated successfully",
            availability
        });

    } catch (error) {
        console.error("Update availability error:", error);

        return res.status(500).json({
            message: "Failed to update availability"
        });
    }
};

module.exports = {
    getMyAvailability,
    updateMyAvailability
};
