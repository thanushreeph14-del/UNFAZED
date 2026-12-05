
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
    UserRound,
    Languages,
    Stethoscope,
    Heart,
    AlertCircle,
    Send
} from "lucide-react";

import { getPublicProfile } from "../services/therapistService";
import API_URL from "../services/api";

function PublicProfile() {
    const { slug } = useParams();

    const [therapist, setTherapist] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [formData, setFormData] = useState({
        clientName: "",
        clientEmail: "",
        message: ""
    });
    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState("");
    const [formError, setFormError] = useState("");

    useEffect(() => {
        const loadProfile = async () => {
            try {
                const data = await getPublicProfile(slug);
                setTherapist(data);

                document.title = `${data.name} | UNFAZED`;

                let description = document.querySelector('meta[name="description"]');

                if (!description) {
                    description = document.createElement("meta");
                    description.name = "description";
                    document.head.appendChild(description);
                }

                description.content = data.bio || `View ${data.name}'s therapist profile on UNFAZED.`;

            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        };

        loadProfile();
    }, [slug]);

    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSubmitting(true);
        setSuccess("");
        setFormError("");

        try {
            const response = await fetch(`${API_URL}/enquiries/${slug}`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(formData)
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Unable to submit enquiry");
            }

            setSuccess(data.message);
            setFormData({
                clientName: "",
                clientEmail: "",
                message: ""
            });

        } catch (err) {
            setFormError(err.message);
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return <div className="public-loading">Loading therapist profile...</div>;
    }

    if (error || !therapist) {
        return (
            <div className="public-loading">
                <AlertCircle size={35} />
                <h2>Profile Not Found</h2>
                <p>{error || "This therapist profile is unavailable."}</p>
            </div>
        );
    }

    return (
        <div className="public-profile-page">

            <nav className="public-navbar">
                <h2>UNFAZED<span>.</span></h2>
                <p>THERAPIST PROFILE</p>
            </nav>

            <main className="public-profile-container">

                <section className="public-hero">
                    <div className="public-avatar">
                        <UserRound size={55} />
                    </div>

                    <p className="public-tag">PROFESSIONAL THERAPIST</p>
                    <h1>{therapist.name}</h1>

                    <p className="public-subtitle">
                        A safe space for growth, healing and well-being.
                    </p>
                </section>

                <section className="public-info-card">

                    <div className="public-section">
                        <h2><Heart size={20} /> About Me</h2>
                        <p>
                            {therapist.bio || "Professional profile information will be updated soon."}
                        </p>
                    </div>

                    <div className="public-divider"></div>

                    <div className="public-section">
                        <h2><Stethoscope size={20} /> Specializations</h2>

                        <div className="public-tags">
                            {therapist.specializations?.length > 0 ? (
                                therapist.specializations.map((item, index) => (
                                    <span key={index}>{item}</span>
                                ))
                            ) : (
                                <p>Not specified yet.</p>
                            )}
                        </div>
                    </div>

                    <div className="public-divider"></div>

                    <div className="public-section">
                        <h2><Languages size={20} /> Languages</h2>

                        <div className="public-tags">
                            {therapist.languages?.length > 0 ? (
                                therapist.languages.map((item, index) => (
                                    <span key={index}>{item}</span>
                                ))
                            ) : (
                                <p>Not specified yet.</p>
                            )}
                        </div>
                    </div>

                    <div className="public-divider"></div>

                    <div className="public-section enquiry-section">
                        <h2><Send size={20} /> Request an Appointment</h2>

                        <p>
                            Interested in connecting? Send an enquiry to the therapist.
                        </p>

                        <form onSubmit={handleSubmit} className="enquiry-form">
                            <label>Your Name</label>
                            <input
                                type="text"
                                name="clientName"
                                value={formData.clientName}
                                onChange={handleChange}
                                maxLength="100"
                                required
                                placeholder="Enter your full name"
                            />

                            <label>Email Address</label>
                            <input
                                type="email"
                                name="clientEmail"
                                value={formData.clientEmail}
                                onChange={handleChange}
                                maxLength="254"
                                required
                                placeholder="Enter your email"
                            />

                            <label>Your Message</label>
                            <textarea
                                name="message"
                                value={formData.message}
                                onChange={handleChange}
                                maxLength="2000"
                                required
                                rows="5"
                                placeholder="Tell the therapist how they can help..."
                            />

                            {success && <p className="enquiry-success">{success}</p>}
                            {formError && <p className="enquiry-error">{formError}</p>}

                            <button type="submit" disabled={submitting}>
                                {submitting ? "Submitting..." : "Submit Enquiry"}
                                <Send size={16} />
                            </button>
                        </form>
                    </div>

                </section>

                <footer className="public-footer">
                    <p>© 2026 UNFAZED. Your journey towards well-being matters.</p>
                </footer>

            </main>
        </div>
    );
}

export default PublicProfile;
