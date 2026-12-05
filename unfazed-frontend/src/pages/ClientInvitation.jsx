
import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";

import {
    ShieldCheck,
    Clock,
    UserRound,
    AlertCircle,
    ArrowLeft,
    ArrowRight
} from "lucide-react";

import API_URL from "../services/api";

function ClientInvitation() {
    const { token } = useParams();

    const [invitation, setInvitation] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const verifyInvitation = async () => {
            try {
                const response = await fetch(
                    `${API_URL}/client-invitations/verify/${token}`
                );

                const data = await response.json();

                if (!response.ok) {
                    throw new Error(
                        data.message || "Invalid invitation link"
                    );
                }

                setInvitation(data.invitation);

            } catch (err) {
                setError(
                    err.message || "Unable to verify invitation"
                );
            } finally {
                setLoading(false);
            }
        };

        verifyInvitation();
    }, [token]);

    return (
        <div className="client-invitation-page">

            <div className="client-invitation-card">

                <div className="client-invitation-logo">
                    UNFAZED
                </div>

                {loading ? (
                    <div className="invitation-status">
                        <div className="invitation-loader"></div>

                        <h2>Verifying your invitation...</h2>

                        <p>Please wait a moment.</p>
                    </div>
                ) : error ? (
                    <div className="invitation-status">

                        <AlertCircle
                            size={48}
                            className="invitation-error-icon"
                        />

                        <h2>Invitation Unavailable</h2>

                        <p>{error}</p>

                        <Link
                            to="/"
                            className="invitation-back-link"
                        >
                            <ArrowLeft size={17} />
                            Back to Home
                        </Link>

                    </div>
                ) : invitation ? (
                    <div className="invitation-status">

                        <ShieldCheck
                            size={52}
                            className="invitation-success-icon"
                        />

                        <h1>Welcome to UNFAZED</h1>

                        <p className="invitation-description">
                            Your client invitation has been
                            successfully verified.
                        </p>

                        <div className="invitation-details">

                            <div>
                                <UserRound size={20} />

                                <span>
                                    Client:{" "}
                                    <strong>
                                        {invitation.clientName}
                                    </strong>
                                </span>
                            </div>

                            <div>
                                <UserRound size={20} />

                                <span>
                                    Therapist:{" "}
                                    <strong>
                                        {invitation.therapistName}
                                    </strong>
                                </span>
                            </div>

                            <div>
                                <Clock size={20} />

                                <span>
                                    Invitation expires:{" "}
                                    <strong>
                                        {new Date(
                                            invitation.expiresAt
                                        ).toLocaleString()}
                                    </strong>
                                </span>
                            </div>

                        </div>

                        <p className="invitation-next-message">
                            Your invitation is valid. Create your
                            account to continue to your personal
                            client portal.
                        </p>

                        <Link
                            to={`/client-register/${token}`}
                            className="intake-open-button client-register-button"
                        >
                            Create Client Account
                            <ArrowRight size={18} />
                        </Link>

                    </div>
                ) : null}

            </div>

        </div>
    );
}

export default ClientInvitation;
