
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
    ArrowLeft,
    ShieldCheck,
    LockKeyhole,
    FileText,
    CheckCircle2,
    AlertCircle,
    CalendarDays,
    RotateCcw,
    History
} from "lucide-react";

import {
    getConsentInformation,
    acceptConsent,
    withdrawConsent
} from "../services/clientConsentService";

function ClientConsent() {
    const [consentDocument, setConsentDocument] = useState(null);
    const [consentStatus, setConsentStatus] = useState(null);

    const [agreed, setAgreed] = useState(false);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    useEffect(() => {
        let active = true;

        const loadConsentInformation = async () => {
            try {
                const data = await getConsentInformation();
                if (!active) return;

                setError("");
                setConsentDocument(data.consentDocument);
                setConsentStatus(data.consentStatus);
            } catch (err) {
                if (active) {
                    setError(
                        err.message || "Unable to load consent information."
                    );
                }
            } finally {
                if (active) setLoading(false);
            }
        };

        loadConsentInformation();
        return () => {
            active = false;
        };
    }, []);

    const handleAcceptConsent = async () => {
        if (!agreed) {
            setError("Please read and agree before continuing.");
            return;
        }

        try {
            setSubmitting(true);
            setError("");
            setSuccess("");

            const data = await acceptConsent(
                consentDocument.version
            );

            setConsentStatus(data.consentStatus);
            setAgreed(false);

            setSuccess(data.message);
        } catch (err) {
            setError(
                err.message || "Unable to record your consent."
            );
        } finally {
            setSubmitting(false);
        }
    };

    const handleWithdrawConsent = async () => {
        const confirmed = window.confirm(
            "Are you sure you want to withdraw your consent? " +
            "This may affect services that depend on your consent."
        );

        if (!confirmed) return;

        try {
            setSubmitting(true);
            setError("");
            setSuccess("");

            const data = await withdrawConsent();

            setConsentStatus(data.consentStatus);

            setSuccess(data.message);
        } catch (err) {
            setError(
                err.message || "Unable to withdraw consent."
            );
        } finally {
            setSubmitting(false);
        }
    };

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

    if (loading) {
        return (
            <div className="client-dashboard-page">
                <p>Loading consent information...</p>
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
                    to="/client-dashboard"
                    className="client-back-link"
                >
                    <ArrowLeft size={18} />
                    Dashboard
                </Link>
            </header>

            <main className="client-dashboard-content">
                <span className="client-dashboard-eyebrow">
                    YOUR RIGHTS AND PRIVACY
                </span>

                <h1 className="client-appointments-title">
                    Consent & Privacy
                </h1>

                <p className="client-appointments-description">
                    Understand how your information is handled
                    and manage your consent.
                </p>

                {error && (
                    <div className="client-consent-message error">
                        <AlertCircle size={19} />
                        {error}
                    </div>
                )}

                {success && (
                    <div className="client-consent-message success">
                        <CheckCircle2 size={19} />
                        {success}
                    </div>
                )}

                {consentDocument && (
                    <>
                        {/* Consent Status */}
                        <section className="client-dashboard-card client-consent-status">
                            <div className="client-consent-status-heading">
                                <ShieldCheck size={25} />

                                <div>
                                    <h2>Consent Status</h2>

                                    <span
                                        className={
                                            consentStatus?.agreed &&
                                            !consentStatus?.withdrawn
                                                ? "client-consent-active"
                                                : "client-consent-inactive"
                                        }
                                    >
                                        {consentStatus?.agreed &&
                                        !consentStatus?.withdrawn
                                            ? "Consent Active"
                                            : consentStatus?.withdrawn
                                                ? "Consent Withdrawn"
                                                : "Consent Not Given"}
                                    </span>
                                </div>
                            </div>

                            <p>
                                Consent Document Version:{" "}
                                {consentStatus?.version || "Not accepted"}
                            </p>

                            {consentStatus?.consentDate && (
                                <div className="client-consent-date">
                                    <CalendarDays size={17} />
                                    <span>
                                        Accepted:{" "}
                                        {formatDate(consentStatus.consentDate)}
                                    </span>
                                </div>
                            )}

                            {consentStatus?.withdrawalDate && (
                                <div className="client-consent-date">
                                    <RotateCcw size={17} />
                                    <span>
                                        Withdrawn:{" "}
                                        {formatDate(consentStatus.withdrawalDate)}
                                    </span>
                                </div>
                            )}
                        </section>

                        {/* Consent Document */}
                        <section className="client-dashboard-card client-consent-document">
                            <div className="client-intake-section-heading">
                                <FileText size={23} />
                                <h2>{consentDocument.title}</h2>
                            </div>

                            <p className="client-consent-version">
                                Document Version: {consentDocument.version}
                            </p>

                            {consentDocument.sections.map(
                                (section, index) => (
                                    <div
                                        className="client-consent-section"
                                        key={index}
                                    >
                                        <h3>{section.heading}</h3>
                                        <p>{section.content}</p>
                                    </div>
                                )
                            )}
                        </section>

                        {/* Manage Consent */}
                        <section className="client-dashboard-card client-consent-action">
                            <div className="client-intake-section-heading">
                                <LockKeyhole size={23} />
                                <h2>Manage Your Consent</h2>
                            </div>

                            {consentStatus?.agreed &&
                            !consentStatus?.withdrawn ? (
                                <>
                                    <p>
                                        You have accepted this consent document.
                                        You can request withdrawal below.
                                    </p>

                                    <button
                                        className="client-consent-withdraw-button"
                                        onClick={handleWithdrawConsent}
                                        disabled={submitting}
                                    >
                                        {submitting
                                            ? "Processing..."
                                            : "Withdraw Consent"}
                                    </button>
                                </>
                            ) : (
                                <>
                                    <label className="client-consent-checkbox">
                                        <input
                                            type="checkbox"
                                            checked={agreed}
                                            onChange={(event) =>
                                                setAgreed(event.target.checked)
                                            }
                                        />

                                        <span>
                                            I have read and understood the
                                            information above and agree to
                                            this consent document.
                                        </span>
                                    </label>

                                    <button
                                        className="client-consent-accept-button"
                                        onClick={handleAcceptConsent}
                                        disabled={!agreed || submitting}
                                    >
                                        {submitting
                                            ? "Submitting..."
                                            : "Accept Consent"}
                                    </button>
                                </>
                            )}
                        </section>

                        {/* Consent Activity History */}
                        <section className="client-dashboard-card client-consent-history-card">
                            <div className="client-intake-section-heading">
                                <History size={23} />
                                <h2>Consent Activity History</h2>
                            </div>

                            {consentStatus?.history?.length > 0 ? (
                                <div className="client-consent-history">
                                    {[...consentStatus.history]
                                        .reverse()
                                        .map((item, index) => (
                                            <div
                                                className="client-consent-history-item"
                                                key={
                                                    item._id ||
                                                    `${item.action}-${item.date}-${index}`
                                                }
                                            >
                                                <div className="client-consent-history-icon">
                                                    {item.action === "accepted" ? (
                                                        <CheckCircle2 size={21} />
                                                    ) : (
                                                        <RotateCcw size={21} />
                                                    )}
                                                </div>

                                                <div className="client-consent-history-content">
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
                            ) : (
                                <div className="client-consent-history-empty">
                                    <History size={28} />

                                    <h3>No Consent Activity Yet</h3>

                                    <p>
                                        Your consent acceptance and withdrawal
                                        records will appear here.
                                    </p>
                                </div>
                            )}
                        </section>

                        <p className="client-consent-disclaimer">
                            This is an initial privacy and consent notice.
                            It is not a complete privacy policy or a substitute
                            for a legally reviewed informed-consent agreement.
                            Contact your therapist if you have questions.
                        </p>
                    </>
                )}
            </main>
        </div>
    );
}

export default ClientConsent;
