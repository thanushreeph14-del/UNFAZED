
import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import {
    ArrowLeft,
    Save,
    ClipboardList,
    ShieldCheck
} from "lucide-react";

import {
    getClientIntake,
    saveClientIntake
} from "../services/clientIntakeService";

function ClientIntake() {
    const { id } = useParams();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const [formData, setFormData] = useState({
        reasonForVisit: "",
        therapyGoals: "",
        backgroundInformation: "",
        relevantHealthInformation: "",
        emergencyContact: {
            name: "",
            phone: "",
            relationship: ""
        },
        consent: {
            agreed: false
        }
    });

    useEffect(() => {
        let active = true;

        const loadIntake = async () => {
            try {
                const intake = await getClientIntake(id);

                if (!active) return;

                if (intake) {
                    setFormData({
                        reasonForVisit: intake.reasonForVisit || "",
                        therapyGoals: intake.therapyGoals || "",
                        backgroundInformation: intake.backgroundInformation || "",
                        relevantHealthInformation: intake.relevantHealthInformation || "",
                        emergencyContact: {
                            name: intake.emergencyContact?.name || "",
                            phone: intake.emergencyContact?.phone || "",
                            relationship: intake.emergencyContact?.relationship || ""
                        },
                        consent: {
                            agreed: intake.consent?.agreed || false
                        }
                    });
                }
            } catch (err) {
                if (active) {
                    setError(err.message || "Unable to load intake information.");
                }
            } finally {
                if (active) setLoading(false);
            }
        };

        loadIntake();

        return () => {
            active = false;
        };
    }, [id]);

    const handleChange = (e) => {
        const { name, value } = e.target;

        setFormData((prev) => ({
            ...prev,
            [name]: value
        }));
    };

    const handleEmergencyChange = (e) => {
        const { name, value } = e.target;

        setFormData((prev) => ({
            ...prev,
            emergencyContact: {
                ...prev.emergencyContact,
                [name]: value
            }
        }));
    };

    const handleConsentChange = (e) => {
        setFormData((prev) => ({
            ...prev,
            consent: {
                ...prev.consent,
                agreed: e.target.checked
            }
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        setSaving(true);
        setMessage("");
        setError("");

        try {
            await saveClientIntake(id, formData);
            setMessage("Client intake information saved successfully!");
        } catch (err) {
            setError(err.message || "Unable to save intake information.");
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="ci-page">
                <div className="ci-loading">Loading intake form...</div>
            </div>
        );
    }

    return (
        <div className="ci-page">

            <Link to={`/clients/${id}`} className="ci-back-link">
                <ArrowLeft size={18} />
                Back to Client Profile
            </Link>

            <header className="ci-header">
                <div className="ci-header-icon">
                    <ClipboardList size={27} />
                </div>

                <div>
                    <span className="ci-eyebrow">CLIENT MANAGEMENT</span>
                    <h1>Client Intake Form</h1>
                    <p>Record client background and therapy information.</p>
                </div>
            </header>

            {message && (
                <div className="ci-message ci-success" role="status">
                    <ShieldCheck size={19} />
                    {message}
                </div>
            )}

            {error && (
                <div className="ci-message ci-error" role="alert">
                    {error}
                </div>
            )}

            <form onSubmit={handleSubmit} className="ci-form">

                <section className="ci-section">
                    <div className="ci-section-heading">
                        <div>
                            <span className="ci-section-number">01</span>
                            <h2>Therapy Information</h2>
                        </div>
                        <ClipboardList size={22} />
                    </div>

                    <div className="ci-field">
                        <label htmlFor="ci-reason">Reason for Visit</label>
                        <textarea
                            id="ci-reason"
                            name="reasonForVisit"
                            value={formData.reasonForVisit}
                            onChange={handleChange}
                            placeholder="Why is the client seeking therapy?"
                            rows={4}
                        />
                    </div>

                    <div className="ci-field">
                        <label htmlFor="ci-goals">Therapy Goals</label>
                        <textarea
                            id="ci-goals"
                            name="therapyGoals"
                            value={formData.therapyGoals}
                            onChange={handleChange}
                            placeholder="What does the client hope to achieve?"
                            rows={4}
                        />
                    </div>

                    <div className="ci-field">
                        <label htmlFor="ci-background">Background Information</label>
                        <textarea
                            id="ci-background"
                            name="backgroundInformation"
                            value={formData.backgroundInformation}
                            onChange={handleChange}
                            placeholder="Enter relevant background information"
                            rows={4}
                        />
                    </div>

                    <div className="ci-field">
                        <label htmlFor="ci-health">Relevant Health Information</label>
                        <textarea
                            id="ci-health"
                            name="relevantHealthInformation"
                            value={formData.relevantHealthInformation}
                            onChange={handleChange}
                            placeholder="Enter relevant information, if provided"
                            rows={4}
                        />
                    </div>
                </section>

                <section className="ci-section">
                    <div className="ci-section-heading">
                        <div>
                            <span className="ci-section-number">02</span>
                            <h2>Emergency Contact</h2>
                        </div>
                    </div>

                    <div className="ci-field">
                        <label htmlFor="ci-contact-name">Contact Name</label>
                        <input
                            id="ci-contact-name"
                            name="name"
                            value={formData.emergencyContact.name}
                            onChange={handleEmergencyChange}
                            placeholder="Enter contact name"
                        />
                    </div>

                    <div className="ci-field">
                        <label htmlFor="ci-contact-phone">Phone Number</label>
                        <input
                            id="ci-contact-phone"
                            name="phone"
                            value={formData.emergencyContact.phone}
                            onChange={handleEmergencyChange}
                            placeholder="Enter phone number"
                        />
                    </div>

                    <div className="ci-field">
                        <label htmlFor="ci-contact-relationship">Relationship</label>
                        <input
                            id="ci-contact-relationship"
                            name="relationship"
                            value={formData.emergencyContact.relationship}
                            onChange={handleEmergencyChange}
                            placeholder="Example: Parent, Spouse, Friend"
                        />
                    </div>
                </section>

                <section className="ci-section">
                    <div className="ci-section-heading">
                        <div>
                            <span className="ci-section-number">03</span>
                            <h2>Consent Record</h2>
                        </div>
                        <ShieldCheck size={22} />
                    </div>

                    <label className="ci-consent">
                        <input
                            type="checkbox"
                            checked={formData.consent.agreed}
                            onChange={handleConsentChange}
                        />
                        <span>Consent recorded as agreed</span>
                    </label>

                    <p className="ci-note">
                        This is currently a therapist-managed record.
                        It does not replace a client-facing consent process.
                    </p>
                </section>

                <div className="ci-submit-area">
                    <button
                        type="submit"
                        className="ci-save-button"
                        disabled={saving}
                    >
                        <Save size={19} />
                        {saving ? "Saving Information..." : "Save Intake Information"}
                    </button>
                </div>

            </form>
        </div>
    );
}

export default ClientIntake;
