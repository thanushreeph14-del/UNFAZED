
import { useEffect, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { ArrowLeft, Save, ClipboardList } from "lucide-react";

import {
    getClientIntake,
    saveClientIntake
} from "../services/clientIntakeService";

function ClientIntake() {
    const { id } = useParams();
    const navigate = useNavigate();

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
        const loadIntake = async () => {
            try {
                const intake = await getClientIntake(id);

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
                setError(err.message || "Unable to load intake information");
            } finally {
                setLoading(false);
            }
        };

        loadIntake();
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
            setError(err.message || "Unable to save intake information");
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <div className="intake-page">Loading intake form...</div>;
    }

    return (
        <div className="intake-page">
            <Link to={`/clients/${id}`} className="intake-back-link">
                <ArrowLeft size={18} />
                Back to Client Profile
            </Link>

            <div className="intake-heading">
                <div className="intake-icon">
                    <ClipboardList size={28} />
                </div>
                <div>
                    <h1>Client Intake Form</h1>
                    <p>Record client background and therapy information.</p>
                </div>
            </div>

            {message && <div className="intake-success">{message}</div>}
            {error && <div className="intake-error">{error}</div>}

            <form onSubmit={handleSubmit} className="intake-form">

                <section className="intake-section">
                    <h2>Therapy Information</h2>

                    <label>Reason for Visit</label>
                    <textarea
                        name="reasonForVisit"
                        value={formData.reasonForVisit}
                        onChange={handleChange}
                        placeholder="Why is the client seeking therapy?"
                        rows="4"
                    />

                    <label>Therapy Goals</label>
                    <textarea
                        name="therapyGoals"
                        value={formData.therapyGoals}
                        onChange={handleChange}
                        placeholder="What does the client hope to achieve?"
                        rows="4"
                    />

                    <label>Background Information</label>
                    <textarea
                        name="backgroundInformation"
                        value={formData.backgroundInformation}
                        onChange={handleChange}
                        placeholder="Enter relevant background information"
                        rows="4"
                    />

                    <label>Relevant Health Information</label>
                    <textarea
                        name="relevantHealthInformation"
                        value={formData.relevantHealthInformation}
                        onChange={handleChange}
                        placeholder="Enter relevant information, if provided"
                        rows="4"
                    />
                </section>

                <section className="intake-section">
                    <h2>Emergency Contact</h2>

                    <label>Contact Name</label>
                    <input
                        name="name"
                        value={formData.emergencyContact.name}
                        onChange={handleEmergencyChange}
                        placeholder="Enter contact name"
                    />

                    <label>Phone Number</label>
                    <input
                        name="phone"
                        value={formData.emergencyContact.phone}
                        onChange={handleEmergencyChange}
                        placeholder="Enter phone number"
                    />

                    <label>Relationship</label>
                    <input
                        name="relationship"
                        value={formData.emergencyContact.relationship}
                        onChange={handleEmergencyChange}
                        placeholder="Example: Parent, Spouse, Friend"
                    />
                </section>

                <section className="intake-section">
                    <h2>Consent Record</h2>

                    <label className="consent-checkbox">
                        <input
                            type="checkbox"
                            checked={formData.consent.agreed}
                            onChange={handleConsentChange}
                        />
                        Consent recorded as agreed
                    </label>

                    <p className="intake-note">
                        This is currently a therapist-managed record.
                        It does not replace a client-facing consent process.
                    </p>
                </section>

                <button
                    type="submit"
                    className="intake-save-button"
                    disabled={saving}
                >
                    <Save size={18} />
                    {saving ? "Saving..." : "Save Intake Information"}
                </button>
            </form>
        </div>
    );
}

export default ClientIntake;
