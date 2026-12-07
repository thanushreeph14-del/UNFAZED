import {
    ArrowRight,
    Search,
    ShieldCheck,
    Sparkles,
    Stethoscope,
    UserRound
} from "lucide-react";
import { Link } from "react-router-dom";
import "./PortalSelection.css";

function PortalCard({
    icon: Icon,
    eyebrow,
    title,
    description,
    loginPath,
    registerPath,
    variant
}) {
    return (
        <article className={`portal-card portal-card-${variant}`}>
            <div className="portal-card-topline">
                <span className="portal-card-icon" aria-hidden="true">
                    <Icon size={28} strokeWidth={1.7} />
                </span>
                <span className="portal-card-eyebrow">{eyebrow}</span>
            </div>
            <h2>{title}</h2>
            <p className="portal-card-description">{description}</p>
            <Link className="portal-login-button" to={loginPath}>
                Log in to your portal
                <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <p className="portal-register">
                {variant === "client" ? "Have an invitation?" : "New to UNFAZED?"}{" "}
                <Link to={registerPath}>
                    {variant === "client" ? "Create your account" : "Register"}
                </Link>
            </p>
            {variant === "client" && (
                <p className="portal-invitation-note">
                    Client accounts are created from an invitation sent by your therapist.
                </p>
            )}
        </article>
    );
}

export default function PortalSelection() {
    return (
        <main className="portal-selection">
            <div className="portal-glow portal-glow-left" aria-hidden="true" />
            <div className="portal-glow portal-glow-right" aria-hidden="true" />

            <header className="portal-header">
                <Link className="portal-brand" to="/" aria-label="UNFAZED home">
                    <span className="portal-brand-mark" aria-hidden="true">
                        <Sparkles size={18} />
                    </span>
                    <span>UNFAZED<span className="portal-brand-period">.</span></span>
                </Link>
                <span className="portal-header-caption">
                    THERAPY, WITH CARE
                </span>
            </header>

            <section className="portal-content" aria-labelledby="portal-title">
                <div className="portal-intro">
                    <span className="portal-kicker">
                        A SPACE FOR CARE AND GROWTH
                    </span>
                    <h1 id="portal-title">
                        Welcome to <span>your space.</span>
                    </h1>
                    <p>
                        Thoughtful support for the people who provide care
                        and the people who receive it. Choose your portal to
                        continue.
                    </p>
                </div>

                <div className="portal-cards" aria-label="Choose a portal">
                    <PortalCard
                        icon={Stethoscope}
                        eyebrow="FOR THERAPISTS"
                        title="Your practice, thoughtfully managed."
                        description="Manage your practice, clients, appointments and clinical records."
                        loginPath="/login"
                        registerPath="/register"
                        variant="therapist"
                    />
                    <PortalCard
                        icon={UserRound}
                        eyebrow="FOR CLIENTS"
                        title="Your wellbeing, in one place."
                        description="Book appointments, complete intake forms, manage payments and communicate with your therapist."
                        loginPath="/client-login"
                        registerPath="/client-register"
                        variant="client"
                    />
                </div>

                <section className="therapist-discovery" aria-labelledby="discovery-title">
                    <div className="discovery-icon" aria-hidden="true">
                        <Search size={22} />
                    </div>
                    <div className="discovery-copy">
                        <span className="portal-card-eyebrow">START YOUR SEARCH</span>
                        <h2 id="discovery-title">Looking for a Therapist?</h2>
                        <p>
                            Discover qualified therapists, explore their specializations
                            and connect with the right professional for your needs.
                        </p>
                    </div>
                    <Link className="discovery-button" to="/find-a-therapist">
                        Find a Therapist
                        <ArrowRight size={18} aria-hidden="true" />
                    </Link>
                </section>

                <p className="portal-privacy">
                    <ShieldCheck size={16} aria-hidden="true" />
                    Your care and personal information are treated with respect.
                </p>
            </section>

            <footer className="portal-footer">
                <span>UNFAZED</span>
                <span>Care begins with connection.</span>
            </footer>
        </main>
    );
}
