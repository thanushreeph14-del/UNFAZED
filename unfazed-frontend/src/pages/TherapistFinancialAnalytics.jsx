import { memo, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    AlertCircle,
    ArrowUpRight,
    CalendarDays,
    CheckCircle,
    Clock,
    Package,
    RefreshCw,
    TrendingUp,
    Users,
    IndianRupee
} from "lucide-react";
import {
    CartesianGrid,
    Line,
    LineChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis
} from "recharts";
import API_URL from "../services/api";
import { authenticatedFetch } from "../services/authSession";

const RANGE_OPTIONS = [
    { value: "7d", label: "Last 7 days" },
    { value: "30d", label: "Last 30 days" },
    { value: "3m", label: "Last 3 months" },
    { value: "6m", label: "Last 6 months" },
    { value: "12m", label: "Last 12 months" },
    { value: "custom", label: "Custom range" }
];

function formatAmount(amount) {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0
    }).format(Number(amount) || 0);
}

function formatMonth(month) {
    if (!month) return "";
    const date = new Date(`${month}-01T00:00:00.000Z`);
    return date.toLocaleDateString("en-IN", {
        month: "short",
        year: "2-digit",
        timeZone: "UTC"
    });
}

const MetricCard = memo(function MetricCard({ icon: Icon, label, value, detail }) {
    return (
        <article className="analytics-metric-card">
            <div className="analytics-metric-top">
                <span>{label}</span>
                <Icon size={20} />
            </div>
            <strong>{value}</strong>
            {detail && <small>{detail}</small>}
        </article>
    );
});

const ChartEmpty = memo(function ChartEmpty({ children }) {
    return <div className="analytics-chart-empty">{children}</div>;
});

function TherapistFinancialAnalytics() {
    const [range, setRange] = useState("30d");
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");
    const [analytics, setAnalytics] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [upgradeRequired, setUpgradeRequired] = useState(false);

    const fetchAnalytics = useCallback(async (filters) => {
        try {
            const params = new URLSearchParams({ range: filters.range });
            if (filters.range === "custom") {
                params.set("startDate", filters.startDate);
                params.set("endDate", filters.endDate);
            }

            const response = await authenticatedFetch(
                "therapist",
                `${API_URL}/analytics/dashboard?${params.toString()}`,
                { method: "GET" }
            );
            const data = await response.json();

            if (!response.ok) {
                setUpgradeRequired(data.code === "UPGRADE_REQUIRED");
                throw new Error(data.message || "Unable to fetch analytics");
            }

            setAnalytics(data);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        // This effect initializes state from asynchronous API results.
        // oxlint-disable-next-line react/set-state-in-effect
        fetchAnalytics({ range: "30d", startDate: "", endDate: "" });
    }, [fetchAnalytics]);

    const requestAnalytics = (filters) => {
        setLoading(true);
        setError("");
        setUpgradeRequired(false);
        fetchAnalytics(filters);
    };

    const handleFilterSubmit = (event) => {
        event.preventDefault();
        if (range === "custom" && (!startDate || !endDate)) {
            setError("Choose both a start date and an end date.");
            return;
        }
        requestAnalytics({ range, startDate, endDate });
    };

    const overview = analytics?.overview || {};
    const packageSales = analytics?.packageSales || {};
    const appointments = [
        {
            label: "Total",
            value: overview.totalAppointments || 0,
            icon: CalendarDays
        },
        {
            label: "Completed",
            value: overview.completedAppointments || 0,
            icon: CheckCircle
        },
        {
            label: "Cancelled",
            value: overview.cancelledAppointments || 0,
            icon: AlertCircle
        },
        {
            label: "Upcoming",
            value: overview.upcomingAppointments || 0,
            icon: Clock
        }
    ];
    const noAnalyticsData =
        !overview.totalPurchases &&
        !overview.totalAppointments &&
        !overview.totalActiveClients;

    return (
        <main className="analytics-page">
            <header className="analytics-header">
                <div>
                    <p className="analytics-eyebrow">PRACTICE INSIGHTS</p>
                    <h1>Analytics Dashboard</h1>
                    <p>Revenue, client growth, and appointment performance.</p>
                </div>
                <Link to="/subscription" className="analytics-plan-link">
                    Subscription plans <ArrowUpRight size={16} />
                </Link>
            </header>

            <form className="analytics-filter-bar" onSubmit={handleFilterSubmit}>
                <label>
                    Date range
                    <select
                        value={range}
                        onChange={(event) => setRange(event.target.value)}
                    >
                        {RANGE_OPTIONS.map((option) => (
                            <option value={option.value} key={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                </label>
                {range === "custom" && (
                    <>
                        <label>
                            Start date
                            <input
                                type="date"
                                value={startDate}
                                onChange={(event) => setStartDate(event.target.value)}
                                required
                            />
                        </label>
                        <label>
                            End date
                            <input
                                type="date"
                                value={endDate}
                                onChange={(event) => setEndDate(event.target.value)}
                                required
                            />
                        </label>
                    </>
                )}
                <button type="submit" disabled={loading}>
                    <RefreshCw size={16} />
                    {loading ? "Loading..." : "Apply filters"}
                </button>
                {analytics?.period && (
                    <span className="analytics-period-label">
                        {analytics.period.startDate} – {analytics.period.endDate}
                    </span>
                )}
            </form>

            {error && (
                <div className="analytics-message error">
                    <span>{error}</span>
                    {upgradeRequired && (
                        <Link to="/subscription">View available plans</Link>
                    )}
                    <button
                        type="button"
                        onClick={() => requestAnalytics({
                            range,
                            startDate,
                            endDate
                        })}
                    >
                        Retry
                    </button>
                </div>
            )}

            {analytics?.upgradeRequired && (
                <div className="analytics-upgrade-notice">
                    <div>
                        <strong>Advanced analytics are available on an upgraded plan.</strong>
                        <p>{analytics.upgradeRequired.message}</p>
                    </div>
                    <Link to="/subscription">
                        Compare plans <ArrowUpRight size={16} />
                    </Link>
                </div>
            )}

            {loading && !analytics ? (
                <div className="analytics-loading">Loading your analytics…</div>
            ) : analytics ? (
                <>
                    {noAnalyticsData && (
                        <div className="analytics-empty-state">
                            No practice activity was found for this date range. Your dashboard will populate as clients, appointments, and package purchases are added.
                        </div>
                    )}

                    <section className="analytics-metrics-grid">
                        <MetricCard
                            icon={IndianRupee}
                            label="Captured revenue"
                            value={formatAmount(overview.totalRevenue)}
                            detail="Verified payments in selected period"
                        />
                        <MetricCard
                            icon={Users}
                            label="Active clients"
                            value={overview.totalActiveClients || 0}
                            detail={`${overview.newClients || 0} new in selected period`}
                        />
                        <MetricCard
                            icon={Package}
                            label="Successful package sales"
                            value={packageSales.successfulSales || 0}
                            detail={`${packageSales.totalPurchases || 0} purchase records`}
                        />
                        <MetricCard
                            icon={TrendingUp}
                            label="No-show rate"
                            value={`${Number(overview.noShowRate || 0).toFixed(1)}%`}
                            detail={`${overview.noShowAppointments || 0} no-show appointments`}
                        />
                    </section>

                    <section className="analytics-section">
                        <div className="analytics-section-heading">
                            <div>
                                <p className="analytics-eyebrow">APPOINTMENTS</p>
                                <h2>Appointment activity</h2>
                            </div>
                        </div>
                        <div className="analytics-appointment-grid">
                            {appointments.map(({ label, value, icon }) => (
                                <MetricCard
                                    key={label}
                                    icon={icon}
                                    label={label}
                                    value={value}
                                />
                            ))}
                        </div>
                    </section>

                    {analytics.advancedAvailable ? (
                        <section className="analytics-chart-grid">
                            <article className="analytics-panel">
                                <div className="analytics-section-heading">
                                    <div>
                                        <p className="analytics-eyebrow">REVENUE</p>
                                        <h2>Monthly captured revenue</h2>
                                    </div>
                                </div>
                                {analytics.monthlyRevenue?.length ? (
                                    <div className="analytics-chart">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <LineChart data={analytics.monthlyRevenue}>
                                                <CartesianGrid stroke="#35443a" strokeDasharray="3 3" />
                                                <XAxis
                                                    dataKey="month"
                                                    tickFormatter={formatMonth}
                                                    stroke="#a9afa7"
                                                />
                                                <YAxis
                                                    stroke="#a9afa7"
                                                    tickFormatter={(value) => `₹${value}`}
                                                />
                                                <Tooltip
                                                    labelFormatter={formatMonth}
                                                    formatter={(value) => [formatAmount(value), "Revenue"]}
                                                    contentStyle={{
                                                        background: "#17221b",
                                                        border: "1px solid #35443a",
                                                        borderRadius: 9
                                                    }}
                                                />
                                                <Line
                                                    type="monotone"
                                                    dataKey="revenue"
                                                    stroke="#d6ad63"
                                                    strokeWidth={3}
                                                    dot={{ fill: "#d6ad63", r: 4 }}
                                                />
                                            </LineChart>
                                        </ResponsiveContainer>
                                    </div>
                                ) : (
                                    <ChartEmpty>No captured revenue in this period.</ChartEmpty>
                                )}
                            </article>

                            <article className="analytics-panel">
                                <div className="analytics-section-heading">
                                    <div>
                                        <p className="analytics-eyebrow">CLIENTS</p>
                                        <h2>Client growth</h2>
                                    </div>
                                </div>
                                {analytics.clientGrowth?.length ? (
                                    <div className="analytics-chart">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <LineChart data={analytics.clientGrowth}>
                                                <CartesianGrid stroke="#35443a" strokeDasharray="3 3" />
                                                <XAxis
                                                    dataKey="month"
                                                    tickFormatter={formatMonth}
                                                    stroke="#a9afa7"
                                                />
                                                <YAxis allowDecimals={false} stroke="#a9afa7" />
                                                <Tooltip
                                                    labelFormatter={formatMonth}
                                                    contentStyle={{
                                                        background: "#17221b",
                                                        border: "1px solid #35443a",
                                                        borderRadius: 9
                                                    }}
                                                />
                                                <Line
                                                    type="monotone"
                                                    dataKey="newClients"
                                                    name="New clients"
                                                    stroke="#8b9d83"
                                                    strokeWidth={3}
                                                    dot={{ fill: "#8b9d83", r: 4 }}
                                                />
                                            </LineChart>
                                        </ResponsiveContainer>
                                    </div>
                                ) : (
                                    <ChartEmpty>No new clients in this period.</ChartEmpty>
                                )}
                            </article>
                        </section>
                    ) : (
                        <section className="analytics-locked-panel">
                            <TrendingUp size={24} />
                            <div>
                                <h2>Monthly trends and package breakdown</h2>
                                <p>Upgrade to access revenue and client-growth charts with detailed package sales.</p>
                            </div>
                            <Link to="/subscription">Explore plans <ArrowUpRight size={16} /></Link>
                        </section>
                    )}

                    <section className="analytics-package-panel">
                        <div className="analytics-section-heading">
                            <div>
                                <p className="analytics-eyebrow">PACKAGE SALES</p>
                                <h2>Purchase summary</h2>
                            </div>
                        </div>
                        <div className="analytics-package-summary">
                            <span>Total purchases <strong>{packageSales.totalPurchases || 0}</strong></span>
                            <span>Paid purchases <strong>{analytics.paymentBreakdown?.paid || 0}</strong></span>
                            <span>Pending <strong>{packageSales.pendingPurchases || 0}</strong></span>
                            <span>Failed <strong>{packageSales.failedPurchases || 0}</strong></span>
                            <span>Refunded <strong>{packageSales.refundedPurchases || 0}</strong></span>
                            <span>Active packages <strong>{overview.activePackages || 0}</strong></span>
                        </div>
                        {analytics.advancedAvailable && (
                            analytics.packageSales?.byPackage?.length ? (
                                <div className="analytics-package-table-wrap">
                                    <table className="analytics-package-table">
                                        <thead>
                                            <tr>
                                                <th>Package</th>
                                                <th>Successful sales</th>
                                                <th>Captured revenue</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {analytics.packageSales.byPackage.map((item) => (
                                                <tr key={item.packageName}>
                                                    <td>{item.packageName}</td>
                                                    <td>{item.sales}</td>
                                                    <td>{formatAmount(item.revenue)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <ChartEmpty>No package sales in this period.</ChartEmpty>
                            )
                        )}
                    </section>
                </>
            ) : null}
        </main>
    );
}

export default TherapistFinancialAnalytics;
