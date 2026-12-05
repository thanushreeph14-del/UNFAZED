
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
    ArrowLeft,
    ClipboardList,
    Heart,
    UserRound,
    Phone,
    CalendarDays,
    FileText
} from "lucide-react";

import { getMyClientIntake } from "../services/clientIntakeService";

function ClientIntakeView() {
    const [intake, setIntake] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const loadIntake = async () => {
            try {
                const data = await getMyClientIntake();
                setIntake(data);
            } catch (err) {
                setError(
                    err.message || "Unable to load your intake information."
                );
            } finally {
                setLoading(false);
            }
        };

        loadIntake();
    }, []);

    const formatDate = (date) => {
        if (!date) return "Not available";

        return new Date(date).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "long",
            year: "numeric"
        });
    };

    const renderInformation = (title, value) => (
        <div className="client-intake-info-card">
            <h3>{title}</h3>
            <p>{value || "Not provided yet."}</p>
        </div>
    );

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
                    YOUR PERSONAL INFORMATION
                </span>

                <h1 className="client-appointments-title">
                    My Intake Information
                </h1>

                <p className="client-appointments-description">
                    Review the information shared with your therapist.
                </p>

                {loading ? (
                    <p>Loading your intake information...</p>
                ) : error ? (
                    <p className="client-error">{error}</p>
                ) : !intake ? (
                    <div className="client-appointments-empty">
                        <ClipboardList size={45} />

                        <h2>No Intake Information Yet</h2>

                        <p>
                            Your therapist has not added your intake
                            information yet.
                        </p>
                    </div>
                ) : (
                    <div className="client-intake-sections">

                        <section className="client-dashboard-card">
                            <div className="client-intake-section-heading">
                                <FileText size={23} />
                                <h2>About Your Visit</h2>
                            </div>

                            {renderInformation(
                                "Reason for Visit",
                                intake.reasonForVisit
                            )}

                            {renderInformation(
                                "Therapy Goals",
                                intake.therapyGoals
                            )}
                        </section>

                        <section className="client-dashboard-card">
                            <div className="client-intake-section-heading">
                                <Heart size={23} />
                                <h2>Your Background</h2>
                            </div>

                            {renderInformation(
                                "Background Information",
                                intake.backgroundInformation
                            )}

                            {renderInformation(
                                "Relevant Health Information",
                                intake.relevantHealthInformation
                            )}
                        </section>

                        <section className="client-dashboard-card">
                            <div className="client-intake-section-heading">
                                <Phone size={23} />
                                <h2>Emergency Contact</h2>
                            </div>

                            {renderInformation(
                                "Contact Name",
                                intake.emergencyContact?.name
                            )}

                            {renderInformation(
                                "Phone Number",
                                intake.emergencyContact?.phone
                            )}

                            {renderInformation(
                                "Relationship",
                                intake.emergencyContact?.relationship
                            )}
                        </section>

                        <div className="client-intake-updated">
                            <CalendarDays size={17} />

                            <span>
                                Last updated: {formatDate(intake.updatedAt)}
                            </span>
                        </div>

                    </div>
                )}

            </main>

        </div>
    );
}

export default ClientIntakeView;
