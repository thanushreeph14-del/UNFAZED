
import { useEffect, useState } from "react";

import {
    IndianRupee,
    CreditCard,
    CheckCircle,
    Clock,
    AlertCircle,
    RefreshCw,
    TrendingUp,
    Wallet,
    Download
} from "lucide-react";

import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    PieChart,
    Pie,
    Cell,
    Legend
} from "recharts";

const API_URL = "http://localhost:5000/api";

const COLORS = ["#d6ad63", "#8b9d83", "#c77d6b", "#718096"];

function TherapistFinancialAnalytics() {
    const [analytics, setAnalytics] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const fetchAnalytics = async () => {
        try {
            setLoading(true);
            setError("");

            const token = localStorage.getItem("unfazedToken");

            const response = await fetch(
                `${API_URL}/client-package-purchases/therapist-analytics`,
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Unable to fetch financial analytics"
                );
            }

            setAnalytics(data);

        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAnalytics();
    }, []);

    const formatAmount = (amount) => {
        return new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            maximumFractionDigits: 0
        }).format(amount || 0);
    };

    // CSV DOWNLOAD HELPER
    const downloadCSV = (filename, rows) => {
        if (!rows || rows.length === 0) {
            alert("No data available to export.");
            return;
        }

        const csvContent = rows
            .map(row =>
                row.map(value => {
                    const safeValue = String(value ?? "");
                    return `"${safeValue.replace(/"/g, '""')}"`;
                }).join(",")
            )
            .join("\n");

        const blob = new Blob(
            ["\uFEFF" + csvContent],
            { type: "text/csv;charset=utf-8;" }
        );

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = filename;

        document.body.appendChild(link);
        link.click();

        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    // EXPORT MONTHLY REVENUE
    const exportMonthlyRevenue = () => {
        const monthlyRevenue = analytics?.monthlyRevenue || [];

        const rows = [
            ["UNFAZED - MONTHLY REVENUE REPORT"],
            ["Month", "Revenue (INR)", "Number of Purchases"],
            ...monthlyRevenue.map(item => [
                item.month,
                item.revenue || 0,
                item.purchases || 0
            ])
        ];

        downloadCSV("UNFAZED_Monthly_Revenue_Report.csv", rows);
    };

    // EXPORT PAYMENT SUMMARY
    const exportPaymentSummary = () => {
        const overview = analytics?.overview || {};
        const breakdown = analytics?.paymentBreakdown || {};

        const rows = [
            ["UNFAZED - PAYMENT SUMMARY REPORT"],
            ["Metric", "Value"],
            ["Total Revenue (INR)", overview.totalRevenue || 0],
            ["Pending Revenue (INR)", overview.pendingRevenue || 0],
            ["Total Purchases", overview.totalPurchases || 0],
            ["Successful Payments", breakdown.paid || 0],
            ["Pending Payments", breakdown.pending || 0],
            ["Failed Payments", breakdown.failed || 0],
            ["Other Payments", breakdown.other || 0]
        ];

        downloadCSV("UNFAZED_Payment_Summary_Report.csv", rows);
    };

    if (loading) {
        return (
            <div className="financial-loading">
                Loading financial analytics...
            </div>
        );
    }

    if (error) {
        return (
            <div className="financial-page">
                <div className="payment-error">
                    {error}
                </div>

                <button
                    className="payment-refresh-btn"
                    onClick={fetchAnalytics}
                >
                    <RefreshCw size={16} />
                    Try Again
                </button>
            </div>
        );
    }

    if (!analytics) return null;

    const overview = analytics.overview || {};
    const monthlyRevenue = analytics.monthlyRevenue || [];
    const breakdown = analytics.paymentBreakdown || {};

    const paymentData = [
        {
            name: "Paid",
            value: breakdown.paid || 0
        },
        {
            name: "Pending",
            value: breakdown.pending || 0
        },
        {
            name: "Failed",
            value: breakdown.failed || 0
        },
        {
            name: "Other",
            value: breakdown.other || 0
        }
    ].filter(item => item.value > 0);

    return (
        <div className="financial-page">

            {/* HEADER */}

            <div className="financial-header">
                <div>
                    <p className="payment-eyebrow">
                        FINANCIAL OVERVIEW
                    </p>

                    <h1>Financial Analytics</h1>

                    <p>
                        Understand your revenue and payment performance.
                    </p>
                </div>

                <button
                    className="payment-refresh-btn"
                    onClick={fetchAnalytics}
                >
                    <RefreshCw size={17} />
                    Refresh
                </button>
            </div>

            {/* EXPORT REPORTS */}

            <div className="financial-export-actions">

                <button
                    className="financial-export-btn"
                    onClick={exportMonthlyRevenue}
                >
                    <Download size={17} />
                    Export Monthly Revenue
                </button>

                <button
                    className="financial-export-btn"
                    onClick={exportPaymentSummary}
                >
                    <Download size={17} />
                    Export Payment Summary
                </button>

            </div>

            {/* SUMMARY CARDS */}

            <div className="financial-summary-grid">

                <div className="financial-card">
                    <div className="financial-card-icon">
                        <IndianRupee />
                    </div>

                    <span>Total Revenue</span>

                    <h2>
                        {formatAmount(overview.totalRevenue)}
                    </h2>

                    <small>Successful payments only</small>
                </div>

                <div className="financial-card">
                    <div className="financial-card-icon">
                        <Wallet />
                    </div>

                    <span>Pending Revenue</span>

                    <h2>
                        {formatAmount(overview.pendingRevenue)}
                    </h2>

                    <small>Awaiting successful payment</small>
                </div>

                <div className="financial-card">
                    <div className="financial-card-icon">
                        <CreditCard />
                    </div>

                    <span>Total Purchases</span>

                    <h2>
                        {overview.totalPurchases || 0}
                    </h2>

                    <small>All package purchase records</small>
                </div>

                <div className="financial-card">
                    <div className="financial-card-icon">
                        <TrendingUp />
                    </div>

                    <span>Successful Payments</span>

                    <h2>
                        {overview.successfulPayments || 0}
                    </h2>

                    <small>Completed transactions</small>
                </div>

            </div>

            {/* PAYMENT STATUS CARDS */}

            <div className="financial-status-grid">

                <div className="financial-status-card">
                    <CheckCircle size={21} />

                    <div>
                        <span>Paid</span>
                        <h3>{breakdown.paid || 0}</h3>
                    </div>
                </div>

                <div className="financial-status-card">
                    <Clock size={21} />

                    <div>
                        <span>Pending</span>
                        <h3>{breakdown.pending || 0}</h3>
                    </div>
                </div>

                <div className="financial-status-card">
                    <AlertCircle size={21} />

                    <div>
                        <span>Failed</span>
                        <h3>{breakdown.failed || 0}</h3>
                    </div>
                </div>

            </div>

            {/* CHARTS */}

            <div className="financial-charts-grid">

                {/* MONTHLY REVENUE */}

                <div className="financial-chart-card">

                    <div className="financial-chart-heading">
                        <div>
                            <h2>Monthly Revenue</h2>

                            <p>
                                Revenue generated during the current year
                            </p>
                        </div>
                    </div>

                    <div className="financial-chart">
                        <ResponsiveContainer width="100%" height="100%">

                            <BarChart data={monthlyRevenue}>

                                <CartesianGrid
                                    strokeDasharray="3 3"
                                    stroke="#35443a"
                                    vertical={false}
                                />

                                <XAxis
                                    dataKey="month"
                                    stroke="#a5afa7"
                                    tick={{ fontSize: 12 }}
                                />

                                <YAxis
                                    stroke="#a5afa7"
                                    tickFormatter={(value) => `₹${value}`}
                                    tick={{ fontSize: 11 }}
                                />

                                <Tooltip
                                    formatter={(value) => [
                                        formatAmount(value),
                                        "Revenue"
                                    ]}
                                    contentStyle={{
                                        background: "#17221b",
                                        border: "1px solid #35443a",
                                        borderRadius: "10px",
                                        color: "#ffffff"
                                    }}
                                />

                                <Bar
                                    dataKey="revenue"
                                    fill="#d6ad63"
                                    radius={[6, 6, 0, 0]}
                                    maxBarSize={45}
                                />

                            </BarChart>

                        </ResponsiveContainer>
                    </div>

                </div>

                {/* PAYMENT BREAKDOWN */}

                <div className="financial-chart-card">

                    <div className="financial-chart-heading">
                        <div>
                            <h2>Payment Breakdown</h2>

                            <p>
                                Distribution of purchase statuses
                            </p>
                        </div>
                    </div>

                    <div className="financial-pie-chart">

                        {paymentData.length === 0 ? (

                            <div className="financial-no-data">
                                No payment records available.
                            </div>

                        ) : (

                            <ResponsiveContainer width="100%" height="100%">

                                <PieChart>

                                    <Pie
                                        data={paymentData}
                                        dataKey="value"
                                        nameKey="name"
                                        cx="50%"
                                        cy="45%"
                                        innerRadius={60}
                                        outerRadius={95}
                                        paddingAngle={4}
                                    >

                                        {paymentData.map((entry, index) => (
                                            <Cell
                                                key={entry.name}
                                                fill={COLORS[index]}
                                            />
                                        ))}

                                    </Pie>

                                    <Tooltip
                                        contentStyle={{
                                            background: "#17221b",
                                            border: "1px solid #35443a",
                                            borderRadius: "10px",
                                            color: "#ffffff"
                                        }}
                                    />

                                    <Legend
                                        verticalAlign="bottom"
                                    />

                                </PieChart>

                            </ResponsiveContainer>

                        )}

                    </div>

                </div>

            </div>

        </div>
    );
}

export default TherapistFinancialAnalytics;
