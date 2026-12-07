import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    Languages,
    Stethoscope,
    UserRound
} from "lucide-react";
import { getPublicTherapists } from "../services/therapistService";
import "./FindTherapist.css";

function FindTherapist() {
    const [therapists, setTherapists] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        let current = true;

        getPublicTherapists()
            .then((results) => {
                if (current) setTherapists(results);
            })
            .catch((requestError) => {
                if (current) setError(requestError.message);
            })
            .finally(() => {
                if (current) setLoading(false);
            });

        return () => {
            current = false;
        };
    }, [retry]);

    const retryDirectory = () => {
        setLoading(true);
        setError("");
        setRetry((current) => current + 1);
    };

    return (
        <main className="therapist-directory">
            <header className="directory-header">
                <Link to="/" className="directory-brand" aria-label="UNFAZED home">
                    UNFAZED<span>.</span>
                </Link>
                <Link to="/" className="directory-back">
                    <ArrowLeft size={16} aria-hidden="true" />
                    Back to home
                </Link>
            </header>

            <section className="directory-intro" aria-labelledby="directory-title">
                <p className="directory-eyebrow">FIND THE SUPPORT THAT FITS</p>
                <h1 id="directory-title">Find a Therapist</h1>
                <p>
                    Discover qualified therapists, explore their specializations
                    and connect with the right professional for your needs.
                </p>
            </section>

            <section className="directory-results" aria-live="polite">
                {!loading && !error && (
                    <p className="directory-result-count">
                        {therapists.length} {therapists.length === 1 ? "therapist" : "therapists"} available
                    </p>
                )}

                {loading && (
                    <div className="directory-state" role="status">
                        <span className="directory-spinner" aria-hidden="true" />
                        <p>Loading therapist profiles...</p>
                    </div>
                )}

                {!loading && error && (
                    <div className="directory-state directory-error" role="alert">
                        <AlertCircle size={28} aria-hidden="true" />
                        <h2>We couldn’t load therapist profiles</h2>
                        <p>{error}</p>
                        <button
                            className="directory-retry-button"
                            type="button"
                            onClick={retryDirectory}
                        >
                            Try again
                        </button>
                    </div>
                )}

                {!loading && !error && therapists.length === 0 && (
                    <div className="directory-state">
                        <Stethoscope size={30} aria-hidden="true" />
                        <h2>No therapists are available yet</h2>
                        <p>Please check back later for published therapist profiles.</p>
                    </div>
                )}

                {!loading && !error && therapists.length > 0 && (
                    <div className="therapist-directory-grid">
                        {therapists.map((therapist) => (
                            <article className="therapist-directory-card" key={therapist.slug}>
                                {therapist.profileImage ? (
                                    <img
                                        className="directory-profile-image"
                                        src={therapist.profileImage}
                                        alt={`${therapist.name} profile`}
                                        loading="lazy"
                                        referrerPolicy="no-referrer"
                                    />
                                ) : (
                                    <div className="directory-profile-placeholder" aria-hidden="true">
                                        <UserRound size={38} />
                                    </div>
                                )}
                                <div className="directory-card-content">
                                    <p className="directory-card-eyebrow">THERAPIST</p>
                                    <h2>{therapist.name}</h2>
                                    <p className="directory-bio">
                                        {therapist.bio || "Professional profile information will be updated soon."}
                                    </p>

                                    <div className="directory-card-details">
                                        <div>
                                            <Stethoscope size={16} aria-hidden="true" />
                                            <span>
                                                {therapist.specializations?.length
                                                    ? therapist.specializations.join(", ")
                                                    : "Specializations not listed"}
                                            </span>
                                        </div>
                                        <div>
                                            <Languages size={16} aria-hidden="true" />
                                            <span>
                                                {therapist.languages?.length
                                                    ? therapist.languages.join(", ")
                                                    : "Languages not listed"}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="directory-card-actions">
                                        <Link
                                            className="directory-profile-link"
                                            to={`/therapist/${encodeURIComponent(therapist.slug)}`}
                                        >
                                            View Profile
                                            <ArrowRight size={16} aria-hidden="true" />
                                        </Link>
                                        <Link
                                            className="directory-contact-link"
                                            to={`/therapist/${encodeURIComponent(therapist.slug)}#contact`}
                                        >
                                            Contact Therapist
                                        </Link>
                                    </div>
                                </div>
                            </article>
                        ))}
                    </div>
                )}
            </section>

            <footer className="directory-footer">
                Public profiles are shown only when a therapist has chosen to publish them.
            </footer>
        </main>
    );
}

export default FindTherapist;
