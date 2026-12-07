const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Client = require("../models/Client");
const ClientPackagePurchase = require("../models/ClientPackagePurchase");
const Package = require("../models/Package");
const { getFeatureMinimumTier } = require("../config/subscriptionTiers");

const RANGE_DAYS = {
    "7d": 7,
    "30d": 30
};

const RANGE_MONTHS = {
    "3m": 3,
    "6m": 6,
    "12m": 12
};

function startOfUtcDay(date) {
    return new Date(Date.UTC(
        date.getUTCFullYear(),
        date.getUTCMonth(),
        date.getUTCDate()
    ));
}

function addUtcDays(date, days) {
    const result = new Date(date);
    result.setUTCDate(result.getUTCDate() + days);
    return result;
}

function subtractUtcMonths(date, months) {
    const day = date.getUTCDate();
    const targetMonth = new Date(Date.UTC(
        date.getUTCFullYear(),
        date.getUTCMonth() - months,
        1
    ));
    const lastTargetDay = new Date(Date.UTC(
        targetMonth.getUTCFullYear(),
        targetMonth.getUTCMonth() + 1,
        0
    )).getUTCDate();
    targetMonth.setUTCDate(Math.min(day, lastTargetDay));
    return targetMonth;
}

function parseCustomDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
    }

    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
    ) {
        return null;
    }
    return date;
}

function formatDateOnly(date) {
    return date.toISOString().slice(0, 10);
}

function resolveDateRange(query, now = new Date()) {
    const range = query.range || "30d";
    const today = startOfUtcDay(now);
    let startDate;
    let endExclusive;

    if (range === "custom") {
        startDate = parseCustomDate(query.startDate);
        const endDate = parseCustomDate(query.endDate);
        if (!startDate || !endDate) {
            return {
                error: "Custom ranges require valid YYYY-MM-DD startDate and endDate values."
            };
        }
        if (startDate > endDate) {
            return { error: "startDate must be on or before endDate." };
        }
        endExclusive = addUtcDays(endDate, 1);
    } else if (Object.prototype.hasOwnProperty.call(RANGE_DAYS, range)) {
        startDate = addUtcDays(today, 1 - RANGE_DAYS[range]);
        endExclusive = addUtcDays(today, 1);
    } else if (Object.prototype.hasOwnProperty.call(RANGE_MONTHS, range)) {
        startDate = subtractUtcMonths(today, RANGE_MONTHS[range]);
        endExclusive = addUtcDays(today, 1);
    } else {
        return {
            error: "range must be one of 7d, 30d, 3m, 6m, 12m, or custom."
        };
    }

    return {
        range,
        startDate,
        endExclusive,
        startDateLabel: formatDateOnly(startDate),
        endDateLabel: formatDateOnly(addUtcDays(endExclusive, -1))
    };
}

function capturedPaymentMatch(therapistId, startDate, endExclusive) {
    return {
        therapist: therapistId,
        status: "paid",
        paymentId: { $type: "string", $ne: "" },
        paymentVerifiedAt: {
            $gte: startDate,
            $lt: endExclusive
        }
    };
}

function netPurchaseRevenueExpression() {
    return {
        $subtract: [
            "$packageSnapshot.price",
            {
                $divide: [
                    { $ifNull: ["$amountRefunded", 0] },
                    100
                ]
            }
        ]
    };
}

async function getTherapistAnalytics(therapistId, query, advancedAvailable) {
    const period = resolveDateRange(query);
    if (period.error) return { error: period.error };

    const therapistObjectId = new mongoose.Types.ObjectId(
        therapistId.toString()
    );
    const { startDate, endExclusive } = period;
    const capturedSalesFacets = {
        capturedSales: [
            {
                $group: {
                    _id: null,
                    successfulPayments: { $sum: 1 },
                    totalRevenue: {
                        $sum: netPurchaseRevenueExpression()
                    }
                }
            }
        ]
    };

    if (advancedAvailable) {
        capturedSalesFacets.salesByPackage = [
            {
                $group: {
                    _id: {
                        $ifNull: [
                            "$packageSnapshot.name",
                            "Unnamed package"
                        ]
                    },
                    sales: { $sum: 1 },
                    revenue: {
                        $sum: netPurchaseRevenueExpression()
                    }
                }
            },
            { $sort: { revenue: -1, _id: 1 } }
        ];
        capturedSalesFacets.monthlyRevenue = [
            {
                $group: {
                    _id: {
                        $dateToString: {
                            format: "%Y-%m",
                            date: "$paymentVerifiedAt",
                            timezone: "UTC"
                        }
                    },
                    revenue: { $sum: netPurchaseRevenueExpression() },
                    purchases: { $sum: 1 }
                }
            },
            { $sort: { _id: 1 } }
        ];
    }

    const [
        purchaseSummaryReport,
        capturedPurchaseReport,
        totalActiveClients,
        newClients,
        appointmentReport,
        upcomingAppointmentReport,
        packageReport,
        clientGrowthReport
    ] =
        await Promise.all([
            ClientPackagePurchase.aggregate([
                {
                    $match: {
                        therapist: therapistObjectId,
                        createdAt: {
                            $gte: startDate,
                            $lt: endExclusive
                        }
                    }
                },
                {
                    $group: {
                        _id: null,
                        totalPurchases: { $sum: 1 },
                        paidPurchases: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$status", "paid"] },
                                    1,
                                    0
                                ]
                            }
                        },
                        pendingPurchases: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$status", "pending"] },
                                    1,
                                    0
                                ]
                            }
                        },
                        failedPurchases: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$status", "failed"] },
                                    1,
                                    0
                                ]
                            }
                        },
                        expiredPurchases: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$status", "expired"] },
                                    1,
                                    0
                                ]
                            }
                        },
                        refundedPurchases: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$status", "refunded"] },
                                    1,
                                    0
                                ]
                            }
                        },
                        partiallyRefundedPurchases: {
                            $sum: {
                                $cond: [
                                    {
                                        $eq: [
                                            "$refundStatus",
                                            "partially_refunded"
                                        ]
                                    },
                                    1,
                                    0
                                ]
                            }
                        },
                        pendingRevenue: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$status", "pending"] },
                                    "$packageSnapshot.price",
                                    0
                                ]
                            }
                        }
                    }
                }
            ]),
            ClientPackagePurchase.aggregate([
                {
                    $match: capturedPaymentMatch(
                        therapistObjectId,
                        startDate,
                        endExclusive
                    )
                },
                { $facet: capturedSalesFacets }
            ]),
            Client.countDocuments({
                therapist: therapistObjectId,
                status: "active"
            }),
            Client.countDocuments({
                therapist: therapistObjectId,
                createdAt: {
                    $gte: startDate,
                    $lt: endExclusive
                }
            }),
            Appointment.aggregate([
                {
                    $match: {
                        therapist: therapistObjectId,
                        appointmentDate: {
                            $gte: startDate,
                            $lt: endExclusive
                        }
                    }
                },
                {
                    $group: {
                        _id: null,
                        totalAppointments: { $sum: 1 },
                        completedAppointments: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$status", "completed"] },
                                    1,
                                    0
                                ]
                            }
                        },
                        cancelledAppointments: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$status", "cancelled"] },
                                    1,
                                    0
                                ]
                            }
                        },
                        noShowAppointments: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$status", "no-show"] },
                                    1,
                                    0
                                ]
                            }
                        }
                    }
                },
                {
                    $project: {
                        _id: 0,
                        totalAppointments: 1,
                        completedAppointments: 1,
                        cancelledAppointments: 1,
                        noShowAppointments: 1,
                        noShowRate: {
                            $let: {
                                vars: {
                                    eligible: {
                                        $add: [
                                            "$completedAppointments",
                                            "$noShowAppointments"
                                        ]
                                    }
                                },
                                in: {
                                    $cond: [
                                        { $eq: ["$$eligible", 0] },
                                        0,
                                        {
                                            $multiply: [
                                                {
                                                    $divide: [
                                                        "$noShowAppointments",
                                                        "$$eligible"
                                                    ]
                                                },
                                                100
                                            ]
                                        }
                                    ]
                                }
                            }
                        }
                    }
                }
            ]),
            Appointment.aggregate([
                {
                    $match: {
                        therapist: therapistObjectId,
                        status: "scheduled",
                        appointmentDate: { $gte: new Date() }
                    }
                },
                { $count: "upcomingAppointments" }
            ]),
            Package.aggregate([
                { $match: { therapist: therapistObjectId } },
                {
                    $group: {
                        _id: null,
                        totalPackages: { $sum: 1 },
                        activePackages: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$isActive", true] },
                                    1,
                                    0
                                ]
                            }
                        }
                    }
                }
            ]),
            advancedAvailable
                ? Client.aggregate([
                    {
                        $match: {
                            therapist: therapistObjectId,
                            createdAt: {
                                $gte: startDate,
                                $lt: endExclusive
                            }
                        }
                    },
                    {
                        $group: {
                            _id: {
                                $dateToString: {
                                    format: "%Y-%m",
                                    date: "$createdAt",
                                    timezone: "UTC"
                                }
                            },
                            newClients: { $sum: 1 }
                        }
                    },
                    { $sort: { _id: 1 } }
                ])
                : Promise.resolve([])
        ]);

    const purchaseSummary = purchaseSummaryReport[0] || {};
    const capturedPurchaseData = capturedPurchaseReport[0] || {};
    const capturedSales = capturedPurchaseData.capturedSales?.[0] || {};
    const appointmentSummary = appointmentReport[0] || {};
    const upcomingAppointmentSummary = upcomingAppointmentReport[0] || {};
    const packageSummary = packageReport[0] || {};
    const totalPurchases = purchaseSummary.totalPurchases || 0;
    const successfulPayments = capturedSales.successfulPayments || 0;
    const overview = {
        totalRevenue: capturedSales.totalRevenue || 0,
        pendingRevenue: purchaseSummary.pendingRevenue || 0,
        totalPurchases,
        successfulPayments,
        pendingPayments: purchaseSummary.pendingPurchases || 0,
        failedPayments: purchaseSummary.failedPurchases || 0,
        totalActiveClients,
        newClients,
        totalAppointments: appointmentSummary.totalAppointments || 0,
        completedAppointments: appointmentSummary.completedAppointments || 0,
        cancelledAppointments: appointmentSummary.cancelledAppointments || 0,
        upcomingAppointments:
            upcomingAppointmentSummary.upcomingAppointments || 0,
        noShowAppointments: appointmentSummary.noShowAppointments || 0,
        noShowRate: appointmentSummary.noShowRate || 0,
        activePackages: packageSummary.activePackages || 0,
        totalPackages: packageSummary.totalPackages || 0
    };

    const result = {
        period: {
            range: period.range,
            startDate: period.startDateLabel,
            endDate: period.endDateLabel
        },
        advancedAvailable,
        upgradeRequired: advancedAvailable
            ? null
            : {
                code: "UPGRADE_REQUIRED",
                feature: "analytics.advanced",
                requiredTier: getFeatureMinimumTier("analytics.advanced"),
                message: "Monthly trends and detailed analytics require an advanced plan."
            },
        overview,
        paymentBreakdown: {
            paid: purchaseSummary.paidPurchases || 0,
            pending: overview.pendingPayments,
            failed: overview.failedPayments,
            other:
                totalPurchases -
                overview.pendingPayments -
                overview.failedPayments -
                (purchaseSummary.paidPurchases || 0) -
                (purchaseSummary.expiredPurchases || 0) -
                (purchaseSummary.refundedPurchases || 0)
        },
        packageSales: {
            totalPurchases,
            successfulSales: successfulPayments,
            pendingPurchases: overview.pendingPayments,
            failedPurchases: overview.failedPayments,
            expiredPurchases: purchaseSummary.expiredPurchases || 0,
            refundedPurchases: purchaseSummary.refundedPurchases || 0,
            partiallyRefundedPurchases:
                purchaseSummary.partiallyRefundedPurchases || 0,
            revenue: overview.totalRevenue,
            byPackage: advancedAvailable
                ? (capturedPurchaseData.salesByPackage || []).map((item) => ({
                    packageName: item._id,
                    sales: item.sales,
                    revenue: item.revenue
                }))
                : []
        },
        monthlyRevenue: [],
        clientGrowth: []
    };

    if (advancedAvailable) {
        result.monthlyRevenue = (
            capturedPurchaseData.monthlyRevenue || []
        ).map((item) => ({
            month: item._id,
            revenue: item.revenue,
            purchases: item.purchases
        }));
        result.clientGrowth = clientGrowthReport.map((item) => ({
            month: item._id,
            newClients: item.newClients
        }));
    }

    return result;
}

module.exports = {
    resolveDateRange,
    getTherapistAnalytics
};
