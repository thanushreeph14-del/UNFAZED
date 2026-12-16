
import { useEffect, useState } from "react";
import API_URL from "../services/api";
import { authenticatedFetch } from "../services/authSession";
import {
    CreditCard,
    IndianRupee,
    Package,
    CalendarDays,
    RefreshCw,
    CheckCircle,
    Clock,
    AlertCircle,
    User,
    Mail,
    Phone,
    Download
} from "lucide-react";

function TherapistPaymentHistory() {
    const [purchases, setPurchases] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const fetchPaymentHistory = async () => {
        try {
            const response = await authenticatedFetch(
                "therapist",
                `${API_URL}/client-package-purchases/therapist-history`,
                { method: "GET" }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Unable to fetch payment history"
                );
            }

            setError("");
            setPurchases(data.purchases || []);

        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        // This effect initializes state from asynchronous API results.
        // oxlint-disable-next-line react/set-state-in-effect
        fetchPaymentHistory();
    }, []);

    const formatDate = (date) => {
        if (!date) return "Not available";

        return new Date(date).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric"
        });
    };

    const formatAmount = (amount) => {
        return new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            maximumFractionDigits: 2
        }).format(amount || 0);
    };

    // EXPORT INDIVIDUAL PAYMENT HISTORY TO CSV
    const exportPaymentHistory = () => {
        if (purchases.length === 0) {
            alert("There are no payment records to export.");
            return;
        }

        const headers = [
            "Client Name",
            "Client Email",
            "Package Name",
            "Payment Amount (INR)",
            "Payment Status",
            "Purchase Date"
        ];

        const escapeCSV = (value) => {
            const text = String(value ?? "");
            return `"${text.replace(/"/g, '""')}"`;
        };

        const rows = purchases.map((purchase) => {
            const status = purchase.status || "Unknown";

            const formattedStatus =
                status.toLowerCase() === "paid"
                    ? "Paid"
                    : status.toLowerCase() === "pending"
                    ? "Pending"
                    : status.toLowerCase() === "failed"
                    ? "Failed"
                    : status;

            return [
                purchase.client?.name || "Client details unavailable",
                purchase.client?.email ||
                    purchase.clientAccount?.email ||
                    "Email unavailable",
                purchase.packageSnapshot?.name || "Package",
                formatAmount(purchase.packageSnapshot?.price),
                formattedStatus,
                formatDate(purchase.createdAt)
            ];
        });

        const csvContent = [
            headers.map(escapeCSV).join(","),
            ...rows.map(row => row.map(escapeCSV).join(","))
        ].join("\n");

        const blob = new Blob(
            ["\uFEFF" + csvContent],
            { type: "text/csv;charset=utf-8;" }
        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");
        link.href = url;
        link.download = "UNFAZED_Detailed_Payment_History.csv";

        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        URL.revokeObjectURL(url);
    };

    const paidCount = purchases.filter(
        item => item.status === "paid"
    ).length;

    const pendingCount = purchases.filter(
        item => item.status === "pending"
    ).length;

    const totalRevenue = purchases
        .filter(item => item.status === "paid")
        .reduce((total, item) => {
            const gross = Number(item.packageSnapshot?.price) || 0;
            const refunded = (Number(item.amountRefunded) || 0) / 100;
            return total + Math.max(0, gross - refunded);
        }, 0);

    const getStatusIcon = (status) => {
        if (status === "paid") return <CheckCircle size={15} />;
        if (status === "pending") return <Clock size={15} />;

        return <AlertCircle size={15} />;
    };

    if (loading) {
        return (
            <div className="payment-history-loading">
                Loading payment history...
            </div>
        );
    }

    return (
        <div className="payment-history-page">

            {/* HEADER */}

            <div className="payment-history-header">
                <div>
                    <p className="payment-eyebrow">
                        FINANCIAL OVERVIEW
                    </p>

                    <h1>Payment History</h1>

                    <p>
                        Track your client package purchases and payments.
                    </p>
                </div>

                <div className="payment-history-actions">

                    <button
                        className="payment-export-btn"
                        onClick={exportPaymentHistory}
                        disabled={purchases.length === 0}
                    >
                        <Download size={17} />
                        Export Payment History
                    </button>

                    <button
                        className="payment-refresh-btn"
                        onClick={fetchPaymentHistory}
                    >
                        <RefreshCw size={17} />
                        Refresh
                    </button>

                </div>
            </div>

            {error && (
                <div className="payment-error">
                    {error}
                </div>
            )}

            {/* SUMMARY CARDS */}

            <div className="payment-summary-grid">

                <div className="payment-summary-card">
                    <div className="payment-summary-icon">
                        <IndianRupee />
                    </div>

                    <span>Total Revenue</span>

                    <h2>{formatAmount(totalRevenue)}</h2>
                </div>

                <div className="payment-summary-card">
                    <div className="payment-summary-icon">
                        <CreditCard />
                    </div>

                    <span>Total Purchases</span>

                    <h2>{purchases.length}</h2>
                </div>

                <div className="payment-summary-card">
                    <div className="payment-summary-icon">
                        <CheckCircle />
                    </div>

                    <span>Successful Payments</span>

                    <h2>{paidCount}</h2>
                </div>

                <div className="payment-summary-card">
                    <div className="payment-summary-icon">
                        <Clock />
                    </div>

                    <span>Pending Payments</span>

                    <h2>{pendingCount}</h2>
                </div>

            </div>

            {/* PAYMENT TABLE */}

            <div className="payment-history-content">

                <div className="payment-table-heading">
                    <div>
                        <h2>Recent Transactions</h2>

                        <p>
                            Your client package payment records
                        </p>
                    </div>
                </div>

                {purchases.length === 0 ? (

                    <div className="payment-empty">
                        <Package size={42} />

                        <h3>No payments yet</h3>

                        <p>
                            Client package purchases will appear here.
                        </p>
                    </div>

                ) : (

                    <div className="payment-table-wrapper">

                        <table className="payment-table">

                            <thead>
                                <tr>
                                    <th>Client Details</th>
                                    <th>Package</th>
                                    <th>Amount</th>
                                    <th>Status</th>
                                    <th>Payment ID</th>
                                    <th>Purchase Date</th>
                                    <th>Expiry Date</th>
                                </tr>
                            </thead>

                            <tbody>

                                {purchases.map((purchase) => (

                                    <tr key={purchase._id}>

                                        <td>
                                            <div className="payment-package-name">

                                                <User size={17} />

                                                <div>
                                                    <strong>
                                                        {purchase.client?.name ||
                                                            "Client details unavailable"}
                                                    </strong>

                                                    <small>
                                                        <Mail
                                                            size={12}
                                                            style={{
                                                                display: "inline",
                                                                marginRight: "5px"
                                                            }}
                                                        />

                                                        {purchase.client?.email ||
                                                            purchase.clientAccount?.email ||
                                                            "Email unavailable"}
                                                    </small>

                                                    {purchase.client?.phone && (
                                                        <small>
                                                            <Phone
                                                                size={12}
                                                                style={{
                                                                    display: "inline",
                                                                    marginRight: "5px"
                                                                }}
                                                            />

                                                            {purchase.client.phone}
                                                        </small>
                                                    )}

                                                </div>
                                            </div>
                                        </td>

                                        <td>
                                            <div className="payment-package-name">
                                                <Package size={17} />

                                                <div>
                                                    <strong>
                                                        {purchase.packageSnapshot?.name ||
                                                            "Package"}
                                                    </strong>

                                                    <small>
                                                        {purchase.totalSessions || 0} sessions
                                                    </small>
                                                </div>
                                            </div>
                                        </td>

                                        <td className="payment-amount">
                                            {formatAmount(
                                                purchase.packageSnapshot?.price
                                            )}
                                        </td>

                                        <td>
                                            <span
                                                className={`payment-status ${purchase.status}`}
                                            >
                                                {getStatusIcon(purchase.status)}

                                                {purchase.status || "Unknown"}
                                            </span>
                                        </td>

                                        <td className="payment-id">
                                            {purchase.paymentId ||
                                                "Not available"}
                                        </td>

                                        <td>
                                            <span className="payment-date">
                                                <CalendarDays size={14} />

                                                {formatDate(purchase.createdAt)}
                                            </span>
                                        </td>

                                        <td>
                                            {formatDate(purchase.expiryDate)}
                                        </td>

                                    </tr>

                                ))}

                            </tbody>

                        </table>

                    </div>

                )}

            </div>

        </div>
    );
}

export default TherapistPaymentHistory;
