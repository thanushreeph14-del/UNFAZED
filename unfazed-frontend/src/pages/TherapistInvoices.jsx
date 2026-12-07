
import { useEffect, useState } from "react";
import {
    FileText,
    Receipt,
    IndianRupee,
    CalendarDays,
    UserRound,
    Package,
    RefreshCw,
    Eye,
    X,
    Mail,
    ShieldCheck,
    Download
} from "lucide-react";

import {
    apiRequest,
    getMyInvoices,
    downloadInvoicePdf
} from "../api";

const EXISTING_PURCHASE_ID = "6b12ac95357c8dc2ac297824";

const TherapistInvoices = () => {
    const [invoices, setInvoices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [recovering, setRecovering] = useState(false);
    const [downloadingInvoiceId, setDownloadingInvoiceId] = useState(null);
    const [error, setError] = useState("");
    const [downloadError, setDownloadError] = useState("");
    const [recoveryMessage, setRecoveryMessage] = useState("");
    const [selectedInvoice, setSelectedInvoice] = useState(null);

    const fetchInvoices = async () => {
        try {
            const response = await getMyInvoices();
            setError("");
            setInvoices(response.invoices || []);
        } catch (err) {
            setError(err.message || "Unable to load invoices.");
        } finally {
            setLoading(false);
        }
    };

    const refreshInvoices = () => {
        setLoading(true);
        setError("");
        fetchInvoices();
    };

    useEffect(() => {
        // This effect initializes state from asynchronous API results.
        // oxlint-disable-next-line react/set-state-in-effect
        fetchInvoices();
    }, []);

    const recoverInvoice = async () => {
        try {
            setRecovering(true);
            setError("");
            setRecoveryMessage("");

            const response = await apiRequest(
                `/invoices/recover/${EXISTING_PURCHASE_ID}`,
                {
                    method: "POST"
                }
            );

            setRecoveryMessage(
                response.message || "Invoice recovered successfully!"
            );

            await fetchInvoices();

        } catch (err) {
            setError(
                err.message || "Unable to recover the invoice."
            );
        } finally {
            setRecovering(false);
        }
    };

    const handleDownload = async (invoiceId) => {
        try {
            setDownloadingInvoiceId(invoiceId);
            setDownloadError("");

            await downloadInvoicePdf(invoiceId);

        } catch (err) {
            setDownloadError(
                err.message || "Unable to download invoice PDF."
            );
        } finally {
            setDownloadingInvoiceId(null);
        }
    };

    const formatCurrency = (amount) => {
        return new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            maximumFractionDigits: 2
        }).format(amount || 0);
    };

    const formatDate = (date) => {
        if (!date) return "—";

        return new Date(date).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric"
        });
    };

    return (
        <div className="therapist-invoices-page">

            <div className="invoice-page-header">
                <div>
                    <span className="invoice-eyebrow">
                        FINANCIAL MANAGEMENT
                    </span>

                    <h1>Invoice History</h1>

                    <p>
                        View and manage invoices generated from
                        your client package payments.
                    </p>
                </div>

                <button
                    className="invoice-refresh-btn"
                    onClick={refreshInvoices}
                    disabled={loading || recovering}
                >
                    <RefreshCw size={17} />
                    Refresh
                </button>
            </div>

            <div className="invoice-summary-grid">

                <div className="invoice-summary-card">
                    <div className="invoice-summary-icon">
                        <Receipt size={21} />
                    </div>

                    <div>
                        <span>Total Invoices</span>
                        <h2>{invoices.length}</h2>
                    </div>
                </div>

                <div className="invoice-summary-card">
                    <div className="invoice-summary-icon">
                        <IndianRupee size={21} />
                    </div>

                    <div>
                        <span>Total Invoiced</span>
                        <h2>
                            {formatCurrency(
                                invoices.reduce(
                                    (total, invoice) =>
                                        total + (invoice.totalAmount || 0),
                                    0
                                )
                            )}
                        </h2>
                    </div>
                </div>

                <div className="invoice-summary-card">
                    <div className="invoice-summary-icon">
                        <FileText size={21} />
                    </div>

                    <div>
                        <span>Paid Invoices</span>
                        <h2>
                            {invoices.filter(
                                invoice => invoice.paymentStatus === "paid"
                            ).length}
                        </h2>
                    </div>
                </div>

            </div>

            <div className="invoice-table-card">

                <div className="invoice-table-heading">
                    <div>
                        <h2>All Invoices</h2>
                        <p>Your generated payment invoices</p>
                    </div>
                </div>

                {recoveryMessage && (
                    <div className="invoice-message">
                        <ShieldCheck size={22} />
                        <p>{recoveryMessage}</p>
                    </div>
                )}

                {downloadError && (
                    <div className="invoice-message invoice-error">
                        <p>{downloadError}</p>
                    </div>
                )}

                {loading ? (
                    <div className="invoice-message">
                        <RefreshCw className="invoice-loading-icon" />
                        <p>Loading invoices...</p>
                    </div>
                ) : error ? (
                    <div className="invoice-message invoice-error">
                        <p>{error}</p>

                        <button onClick={refreshInvoices}>
                            Try Again
                        </button>
                    </div>
                ) : invoices.length === 0 ? (
                    <div className="invoice-message">
                        <FileText size={42} />

                        <h3>No invoices available</h3>

                        <p>
                            We found an existing paid purchase.
                            You can securely verify it with Razorpay
                            and recover its missing invoice.
                        </p>

                        <button
                            className="invoice-refresh-btn"
                            onClick={recoverInvoice}
                            disabled={recovering}
                        >
                            {recovering ? (
                                <>
                                    <RefreshCw className="invoice-loading-icon" />
                                    Verifying Payment...
                                </>
                            ) : (
                                <>
                                    <ShieldCheck size={17} />
                                    Recover Missing Invoice
                                </>
                            )}
                        </button>
                    </div>
                ) : (
                    <div className="invoice-table-wrapper">
                        <table className="invoice-table">
                            <thead>
                                <tr>
                                    <th>Invoice Number</th>
                                    <th>Client</th>
                                    <th>Package</th>
                                    <th>Amount</th>
                                    <th>Payment Date</th>
                                    <th>Status</th>
                                    <th>Action</th>
                                </tr>
                            </thead>

                            <tbody>
                                {invoices.map((invoice) => (
                                    <tr key={invoice._id}>
                                        <td className="invoice-number">
                                            {invoice.invoiceNumber}
                                        </td>

                                        <td>
                                            <strong>
                                                {invoice.clientSnapshot?.name || "Client"}
                                            </strong>
                                            <small>
                                                {invoice.clientSnapshot?.email || ""}
                                            </small>
                                        </td>

                                        <td>
                                            {invoice.packageSnapshot?.name || "Package"}
                                        </td>

                                        <td className="invoice-amount">
                                            {formatCurrency(invoice.totalAmount)}
                                        </td>

                                        <td>
                                            {formatDate(invoice.paymentDate)}
                                        </td>

                                        <td>
                                            <span className="invoice-paid-badge">
                                                Paid
                                            </span>
                                        </td>

                                        <td>
                                            <div className="invoice-action-buttons">
                                                <button
                                                    className="invoice-view-btn"
                                                    onClick={() =>
                                                        setSelectedInvoice(invoice)
                                                    }
                                                >
                                                    <Eye size={16} />
                                                    View
                                                </button>

                                                <button
                                                    className="invoice-download-btn"
                                                    onClick={() =>
                                                        handleDownload(invoice._id)
                                                    }
                                                    disabled={
                                                        downloadingInvoiceId === invoice._id
                                                    }
                                                >
                                                    {downloadingInvoiceId === invoice._id ? (
                                                        <>
                                                            <RefreshCw size={16} className="invoice-loading-icon" />
                                                            Preparing...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Download size={16} />
                                                            PDF
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

            </div>

            {selectedInvoice && (
                <div
                    className="invoice-modal-overlay"
                    onClick={() => setSelectedInvoice(null)}
                >
                    <div
                        className="invoice-detail-modal"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className="invoice-modal-header">
                            <div>
                                <span>INVOICE DETAILS</span>
                                <h2>{selectedInvoice.invoiceNumber}</h2>
                            </div>

                            <button
                                onClick={() => setSelectedInvoice(null)}
                                aria-label="Close invoice details"
                            >
                                <X size={21} />
                            </button>
                        </div>

                        <div className="invoice-detail-content">

                            <div className="invoice-detail-row">
                                <UserRound size={18} />
                                <div>
                                    <span>Client Name</span>
                                    <strong>
                                        {selectedInvoice.clientSnapshot?.name}
                                    </strong>
                                </div>
                            </div>

                            <div className="invoice-detail-row">
                                <Mail size={18} />
                                <div>
                                    <span>Client Email</span>
                                    <strong>
                                        {selectedInvoice.clientSnapshot?.email}
                                    </strong>
                                </div>
                            </div>

                            <div className="invoice-detail-row">
                                <Package size={18} />
                                <div>
                                    <span>Package</span>
                                    <strong>
                                        {selectedInvoice.packageSnapshot?.name}
                                    </strong>
                                </div>
                            </div>

                            <div className="invoice-detail-row">
                                <CalendarDays size={18} />
                                <div>
                                    <span>Payment Date</span>
                                    <strong>
                                        {formatDate(selectedInvoice.paymentDate)}
                                    </strong>
                                </div>
                            </div>

                            <div className="invoice-amount-breakdown">
                                <div>
                                    <span>Subtotal</span>
                                    <strong>
                                        {formatCurrency(selectedInvoice.subtotal)}
                                    </strong>
                                </div>

                                <div>
                                    <span>Tax</span>
                                    <strong>
                                        {formatCurrency(selectedInvoice.taxAmount)}
                                    </strong>
                                </div>

                                <div className="invoice-total-row">
                                    <span>Total Paid</span>
                                    <strong>
                                        {formatCurrency(selectedInvoice.totalAmount)}
                                    </strong>
                                </div>
                            </div>

                            <div className="invoice-payment-reference">
                                <span>Payment ID</span>
                                <p>{selectedInvoice.paymentId}</p>
                            </div>

                            <span className="invoice-paid-badge">
                                Payment Successful
                            </span>

                            <button
                                className="invoice-download-btn invoice-modal-download-btn"
                                onClick={() =>
                                    handleDownload(selectedInvoice._id)
                                }
                                disabled={
                                    downloadingInvoiceId === selectedInvoice._id
                                }
                            >
                                {downloadingInvoiceId === selectedInvoice._id ? (
                                    <>
                                        <RefreshCw size={17} className="invoice-loading-icon" />
                                        Preparing PDF...
                                    </>
                                ) : (
                                    <>
                                        <Download size={17} />
                                        Download Invoice PDF
                                    </>
                                )}
                            </button>

                        </div>
                    </div>
                </div>
            )}

        </div>
    );
};

export default TherapistInvoices;
