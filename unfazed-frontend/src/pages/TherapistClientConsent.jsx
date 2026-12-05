
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import {
    ArrowLeft,
    ShieldCheck,
    UserRound,
    Mail,
    CalendarDays,
    CheckCircle2,
    XCircle,
    Clock,
    FileText,
    History,
    AlertCircle
} from "lucide-react";

import { getClientConsent } from "../services/therapistConsentService";

function TherapistClientConsent() {
    const { id, clientId } = useParams();

    const selectedClientId = clientId || id;

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const loadConsent = async () => {
            try {
                setLoading(true);
                setError("");

                if (!selectedClientId) {
                    throw new Error("Client ID is missing.");
                }

                const result = await getClientConsent(selectedClientId);
                setData(result);
            } catch (err) {
                setError(
                    err.message || "Unable to load consent details."
                );
            } finally {
                setLoading(false);
            }
        };

        loadConsent();
    }, [selectedClientId]);

    const formatDate = (date) => {
        if (!date) return "Not available";

        return new Date(date).toLocaleString("en-IN", {
            day: "numeric",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    };

    const consent = data?.consentStatus;
    const history = consent?.history || [];

    if (loading) {
        return (
            <div className="client-dashboard-page">
                <p>Loading client consent details...</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="client-dashboard-page">
                <header className="client-dashboard-header">
                    <div className="client-dashboard-logo">
                        UNFAZED
                    </div>

                    <Link to="/clients" className="client-back-link">
                        <ArrowLeft size={18} />
                        Clients
                    </Link>
                </header>

                <main className="client-dashboard-content">
                    <div className="client-consent-message error">
                        <AlertCircle size={20} />
                        {error}
                    </div>
                </main>
            </div>
        );
    }

    return (
        <div className="client-dashboard-page">
            <header className="client-dashboard-header">
                <div className="client-dashboard-logo">
                    UNFAZED
                </div>

                <Link
                    to={`/clients/${selectedClientId}`}
                    className="client-back-link"
                >
                    <ArrowLeft size={18} />
                    Client Profile
                </Link>
            </header>

            <main className="client-dashboard-content">
                <span className="client-dashboard-eyebrow">
                    CLIENT RECORDS
                </span>

                <h1 className="client-appointments-title">
                    Client Consent Details
                </h1>

                <p className="client-appointments-description">
                    Review this client's consent status and activity history.
                </p>

                {/* Client Information */}
                <section className="client-dashboard-card therapist-consent-card">
                    <div className="client-intake-section-heading">
                        <UserRound size={23} />
                        <h2>Client Information</h2>
                    </div>

                    <div className="client-detail-item">
                        <UserRound size={20} />
                        <div>
                            <span>Client Name</span>
                            <p>{data.client?.name || "Not available"}</p>
                        </div>
                    </div>

                    <div className="client-detail-item">
                        <Mail size={20} />
                        <div>
                            <span>Email Address</span>
                            <p>{data.client?.email || "Not available"}</p>
                        </div>
                    </div>
                </section>

                {/* Consent Status */}
                <section className="client-dashboard-card therapist-consent-card">
                    <div className="client-intake-section-heading">
                        <ShieldCheck size={23} />
                        <h2>Consent Status</h2>
                    </div>

                    {!consent ? (
                        <div className="therapist-consent-empty">
                            <AlertCircle size={28} />

                            <h3>No Consent Record</h3>

                            <p>
                                This client has not created a portal account
                                or has no consent record available yet.
                            </p>
                        </div>
                    ) : (
                        <>
                            <div className="therapist-consent-status">
                                {consent.agreed && !consent.withdrawn ? (
                                    <>
                                        <CheckCircle2 size={23} />
                                        <span>Consent Active</span>
                                    </>
                                ) : consent.withdrawn ? (
                                    <>
                                        <XCircle size={23} />
                                        <span>Consent Withdrawn</span>
                                    </>
                                ) : (
                                    <>
                                        <Clock size={23} />
                                        <span>Consent Not Given</span>
                                    </>
                                )}
                            </div>

                            <div className="therapist-consent-detail">
                                <span>Document Version</span>
                                <strong>
                                    {consent.version || "Not accepted"}
                                </strong>
                            </div>

                            <div className="therapist-consent-detail">
                                <span>Acceptance Date</span>
                                <strong>
                                    {formatDate(consent.consentDate)}
                                </strong>
                            </div>

                            <div className="therapist-consent-detail">
                                <span>Withdrawal Date</span>
                                <strong>
                                    {formatDate(consent.withdrawalDate)}
                                </strong>
                            </div>
                        </>
                    )}
                </section>

                {/* Consent History */}
                <section className="client-dashboard-card therapist-consent-card">
                    <div className="client-intake-section-heading">
                        <History size={23} />
                        <h2>Consent Activity History</h2>
                    </div>

                    {!consent || history.length === 0 ? (
                        <div className="therapist-consent-empty">
                            <FileText size={28} />

                            <h3>No Activity Yet</h3>

                            <p>
                                Consent acceptance and withdrawal events
                                will appear here when recorded.
                            </p>
                        </div>
                    ) : (
                        <div className="therapist-consent-history">
                            {history.map((item, index) => (
                                <div
                                    className="therapist-consent-history-item"
                                    key={item._id || `${item.action}-${index}`}
                                >
                                    <div className="therapist-consent-history-icon">
                                        {item.action === "accepted" ? (
                                            <CheckCircle2 size={21} />
                                        ) : (
                                            <XCircle size={21} />
                                        )}
                                    </div>

                                    <div className="therapist-consent-history-content">
                                        <h3>
                                            {item.action === "accepted"
                                                ? "Consent Accepted"
                                                : "Consent Withdrawn"}
                                        </h3>

                                        <p>
                                            Document Version:{" "}
                                            {item.version || "Not available"}
                                        </p>

                                        <span>
                                            <CalendarDays size={15} />
                                            {formatDate(item.date)}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>

                <p className="therapist-consent-notice">
                    This page displays recorded consent activity.
                    It does not independently establish legal compliance
                    or replace professional consent documentation.
                </p>
            </main>
        </div>
    );
}

export default TherapistClientConsent;
