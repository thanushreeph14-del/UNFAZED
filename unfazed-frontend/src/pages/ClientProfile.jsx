
import { useEffect, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";

import {
    ArrowLeft,
    User,
    Mail,
    Phone,
    Calendar,
    Activity,
    ClipboardList,
    Send,
    Copy,
    CheckCircle,
    ShieldCheck,
    FileText,
    AlertCircle
} from "lucide-react";

import { getMyClients } from "../services/clientService";
import { createClientInvitation } from "../services/clientInvitationService";

function ClientProfile() {
    const { id } = useParams();
    const navigate = useNavigate();

    const [client, setClient] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [inviting, setInviting] = useState(false);
    const [invitationLink, setInvitationLink] = useState("");
    const [invitationMessage, setInvitationMessage] = useState("");
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        const loadClient = async () => {
            try {
                const clients = await getMyClients();

                const selectedClient = clients.find(
                    (item) => item._id === id
                );

                if (!selectedClient) {
                    setError("Client not found.");
                } else {
                    setClient(selectedClient);
                }
            } catch (err) {
                setError(
                    err.message || "Unable to load client profile."
                );
            } finally {
                setLoading(false);
            }
        };

        loadClient();
    }, [id]);

    const handleSendInvitation = async () => {
        try {
            setInviting(true);
            setInvitationMessage("");
            setInvitationLink("");
            setCopied(false);

            const data = await createClientInvitation(id);

            setInvitationLink(data.invitationLink);
            setInvitationMessage(
                "Invitation link created successfully!"
            );
        } catch (err) {
            setInvitationMessage(
                err.message || "Unable to create invitation."
            );
        } finally {
            setInviting(false);
        }
    };

    const handleCopyInvitation = async () => {
        if (!invitationLink) return;

        try {
            await navigator.clipboard.writeText(invitationLink);

            setCopied(true);
            setInvitationMessage(
                "Invitation link copied successfully!"
            );
        } catch {
            setCopied(false);
            setInvitationMessage(
                "Unable to copy automatically. Please copy the link manually."
            );
        }
    };

    if (loading) {
        return (
            <div className="clients-page">
                Loading client profile...
            </div>
        );
    }

    if (error) {
        return (
            <div className="clients-page">
                <p className="client-error">{error}</p>

                <button onClick={() => navigate("/clients")}>
                    Back to Clients
                </button>
            </div>
        );
    }

    return (
        <div className="clients-page client-profile-page">

            {/* PROFILE ACTIONS */}
            <div className="client-profile-actions">

                <Link
                    to="/clients"
                    className="client-back-link"
                >
                    <ArrowLeft size={18} />
                    Back to Clients
                </Link>

                <div className="client-profile-action-buttons">

                    <Link
                        to={`/clients/${id}/intake`}
                        className="intake-open-button"
                    >
                        <ClipboardList size={18} />
                        Client Intake Form
                    </Link>

                    <Link
                        to={`/clients/${id}/consent`}
                        className="intake-open-button therapist-consent-link"
                    >
                        <ShieldCheck size={18} />
                        Consent & Privacy
                    </Link>

                    <Link
                        to={`/clients/${id}/notes`}
                        className="intake-open-button clinical-notes-open-button"
                    >
                        <FileText size={18} />
                        Open Clinical Notes
                    </Link>

                </div>
            </div>

            {/* CLIENT HEADER */}
            <div className="client-profile-header">

                <div className="client-profile-avatar">
                    <User size={35} />
                </div>

                <div>
                    <h1>{client.name}</h1>
                    <p>Client Profile</p>
                </div>

                <span className={`client-status ${client.status}`}>
                    {client.status}
                </span>

            </div>

            {/* PERSONAL INFORMATION */}
            <div className="client-profile-card">

                <h2>Personal Information</h2>

                <div className="client-profile-details">

                    <div className="client-detail-item">
                        <Mail size={20} />

                        <div>
                            <span>Email Address</span>
                            <p>{client.email}</p>
                        </div>
                    </div>

                    <div className="client-detail-item">
                        <Phone size={20} />

                        <div>
                            <span>Phone Number</span>
                            <p>{client.phone || "Not provided"}</p>
                        </div>
                    </div>

                    <div className="client-detail-item">
                        <Activity size={20} />

                        <div>
                            <span>Client Status</span>
                            <p>{client.status}</p>
                        </div>
                    </div>

                    <div className="client-detail-item">
                        <Calendar size={20} />

                        <div>
                            <span>Client Added On</span>

                            <p>
                                {new Date(
                                    client.createdAt
                                ).toLocaleDateString()}
                            </p>
                        </div>
                    </div>

                </div>
            </div>

            {/* CLIENT PORTAL INVITATION */}
            <div className="client-profile-card client-invitation-card">

                <div className="invitation-heading">
                    <div className="invitation-heading-icon">
                        <Send size={23} />
                    </div>

                    <div>
                        <h2>Client Portal Invitation</h2>
                        <p>
                            Give your client secure access to their
                            personal therapy portal.
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    className="intake-open-button generate-invitation-button"
                    onClick={handleSendInvitation}
                    disabled={inviting}
                >
                    <Send size={18} />

                    {inviting
                        ? "Generating Invitation..."
                        : "Generate Client Invitation"}
                </button>

                {invitationMessage && (
                    <div
                        className={
                            invitationLink
                                ? "client-success invitation-feedback"
                                : "client-error invitation-feedback"
                        }
                        role="status"
                        aria-live="polite"
                    >
                        {invitationLink ? (
                            <CheckCircle size={19} />
                        ) : (
                            <AlertCircle size={19} />
                        )}

                        <span>{invitationMessage}</span>
                    </div>
                )}

                {invitationLink && (
                    <div className="client-invitation-link">

                        <label htmlFor="client-invitation-url">
                            Invitation Link
                        </label>

                        <input
                            id="client-invitation-url"
                            type="text"
                            value={invitationLink}
                            readOnly
                            onFocus={(e) => e.target.select()}
                        />

                        <button
                            type="button"
                            className={`intake-open-button invitation-copy-button ${
                                copied ? "is-copied" : ""
                            }`}
                            onClick={handleCopyInvitation}
                        >
                            {copied ? (
                                <>
                                    <CheckCircle size={19} />
                                    Link Copied!
                                </>
                            ) : (
                                <>
                                    <Copy size={19} />
                                    Copy Link
                                </>
                            )}
                        </button>

                        <div className="invitation-expiry">
                            <ShieldCheck size={17} />

                            <small>
                                This invitation link expires after 48 hours.
                                Share it only with the intended client.
                            </small>
                        </div>

                    </div>
                )}

            </div>

        </div>
    );
}

export default ClientProfile;
