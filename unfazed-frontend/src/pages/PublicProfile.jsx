
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
    ArrowLeft,
    UserRound,
    Languages,
    Stethoscope,
    Heart,
    AlertCircle,
    Send,
    Mail,
    Phone
} from "lucide-react";

import { getPublicProfile } from "../services/therapistService";
import { submitPublicEnquiry } from "../services/enquiryService";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

function PublicProfile() {
    const { slug: legacySlug, therapistId } = useParams();
    const slug = therapistId || legacySlug;

    const [therapist, setTherapist] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [formData, setFormData] = useState({
        clientName: "",
        clientEmail: "",
        clientPhone: "",
        subject: "",
        message: ""
    });
    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState("");
    const [formError, setFormError] = useState("");

    useDocumentTitle(therapist?.name);

    useEffect(() => {
        const loadProfile = async () => {
            try {
                const data = await getPublicProfile(slug);
                setTherapist(data);

                let description = document.querySelector('meta[name="description"]');

                if (!description) {
                    description = document.createElement("meta");
                    description.name = "description";
                    document.head.appendChild(description);
                }

                description.content = data.bio || `View ${data.name}'s therapist profile on UNFAZED.`;

                const setMetaTag = (property, content, isProperty = false) => {
                    const selector = isProperty
                        ? `meta[property="${property}"]`
                        : `meta[name="${property}"]`;
                    let tag = document.querySelector(selector);

                    if (!tag) {
                        tag = document.createElement("meta");
                        if (isProperty) {
                            tag.setAttribute("property", property);
                        } else {
                            tag.name = property;
                        }
                        document.head.appendChild(tag);
                    }

                    tag.content = content;
                };

                setMetaTag("og:title", `${data.name} | UNFAZED`, true);
                setMetaTag("og:description", description.content, true);
                setMetaTag("og:type", "profile", true);
                setMetaTag("og:url", window.location.href, true);

            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        };

        loadProfile();
    }, [slug]);

    useEffect(() => {
        if (!therapist || window.location.hash !== "#contact") return undefined;

        const timer = window.setTimeout(() => {
            document.getElementById("contact")?.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        }, 0);

        return () => window.clearTimeout(timer);
    }, [therapist]);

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
            const data = await submitPublicEnquiry(slug, formData);

            setSuccess(data.message);
            setFormData({
                clientName: "",
                clientEmail: "",
                clientPhone: "",
                subject: "",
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
                <Link className="public-brand" to="/">
                    UNFAZED<span>.</span>
                </Link>
                <Link className="public-directory-link" to="/find-a-therapist">
                    <ArrowLeft size={15} aria-hidden="true" />
                    Therapist directory
                </Link>
                <p>THERAPIST PROFILE</p>
            </nav>

            <main className="public-profile-container">

                <section className="public-hero">
                    {therapist.profileImage ? (
                        <img
                            className="public-avatar public-profile-image"
                            src={therapist.profileImage}
                            alt={`${therapist.name} profile`}
                            referrerPolicy="no-referrer"
                        />
                    ) : (
                        <div className="public-avatar" aria-hidden="true">
                            <UserRound size={55} />
                        </div>
                    )}

                    <p className="public-tag">PROFESSIONAL THERAPIST</p>
                    <h1>{therapist.name}</h1>

                    <p className="public-subtitle">
                        A safe space for growth, healing and well-being.
                    </p>
                    <a className="public-contact-button" href="#contact">
                        Contact Therapist
                        <Send size={16} aria-hidden="true" />
                    </a>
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

                    {(therapist.publicEmail || therapist.publicPhone) && (
                        <>
                            <div className="public-divider"></div>
                            <section className="public-section" aria-labelledby="public-contact-title">
                                <h2 id="public-contact-title">Public contact information</h2>
                                {therapist.publicEmail && (
                                    <a className="public-contact-detail" href={`mailto:${therapist.publicEmail}`}>
                                        <Mail size={17} aria-hidden="true" />
                                        {therapist.publicEmail}
                                    </a>
                                )}
                                {therapist.publicPhone && (
                                    <a
                                        className="public-contact-detail"
                                        href={`tel:${therapist.publicPhone.replace(/[^\d+]/g, "")}`}
                                    >
                                        <Phone size={17} aria-hidden="true" />
                                        {therapist.publicPhone}
                                    </a>
                                )}
                            </section>
                        </>
                    )}

                    <div className="public-divider"></div>

                    <div className="public-section enquiry-section" id="contact">
                        <h2><Send size={20} /> Request an Appointment</h2>

                        <p>
                            Interested in connecting? Send a private enquiry to the therapist.
                        </p>

                        <form onSubmit={handleSubmit} className="enquiry-form">
                            <label htmlFor="enquiry-name">Your Name</label>
                            <input
                                id="enquiry-name"
                                type="text"
                                name="clientName"
                                value={formData.clientName}
                                onChange={handleChange}
                                autoComplete="name"
                                maxLength="100"
                                required
                                placeholder="Enter your full name"
                            />

                            <label htmlFor="enquiry-email">Email Address</label>
                            <input
                                id="enquiry-email"
                                type="email"
                                name="clientEmail"
                                value={formData.clientEmail}
                                onChange={handleChange}
                                autoComplete="email"
                                maxLength="254"
                                required
                                placeholder="Enter your email"
                            />

                            <label htmlFor="enquiry-phone">Phone Number (optional)</label>
                            <input
                                id="enquiry-phone"
                                type="tel"
                                name="clientPhone"
                                value={formData.clientPhone}
                                onChange={handleChange}
                                autoComplete="tel"
                                maxLength="32"
                                pattern={"[+0-9().\\s-]{6,32}"}
                                placeholder="+1 555 123 4567"
                            />

                            <label htmlFor="enquiry-subject">Subject</label>
                            <input
                                id="enquiry-subject"
                                type="text"
                                name="subject"
                                value={formData.subject}
                                onChange={handleChange}
                                maxLength="150"
                                required
                                placeholder="What would you like to discuss?"
                            />

                            <label htmlFor="enquiry-message">Your Message</label>
                            <textarea
                                id="enquiry-message"
                                name="message"
                                value={formData.message}
                                onChange={handleChange}
                                maxLength="2000"
                                required
                                rows="5"
                                placeholder="Tell the therapist how they can help..."
                            />

                            {success && <p className="enquiry-success" role="status">{success}</p>}
                            {formError && <p className="enquiry-error" role="alert">{formError}</p>}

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
