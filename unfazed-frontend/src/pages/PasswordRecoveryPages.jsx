import { useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowLeft,
    ArrowRight,
    Eye,
    EyeOff,
    Lock,
    Mail
} from "lucide-react";
import {
    requestPasswordReset,
    submitPasswordReset
} from "../services/passwordResetService";
import { clearAccessToken } from "../services/authSession";
import "./PasswordRecoveryPages.css";

const PORTAL_COPY = {
    therapist: {
        title: "Therapist Portal",
        loginPath: "/login",
        forgotPath: "/forgot-password",
        resetPath: "/reset-password"
    },
    client: {
        title: "Client Portal",
        loginPath: "/client-login",
        forgotPath: "/client-forgot-password",
        resetPath: "/client-reset-password"
    }
};

function RecoveryShell({ role, heading, description, children }) {
    const portal = PORTAL_COPY[role];
    return (
        <main className="auth-page password-recovery-page">
            <div className="auth-brand">
                <h1>UNFAZED<span>.</span></h1>
                <p>Care begins with connection.</p>
            </div>
            <section className="auth-card password-recovery-card">
                <header className="auth-heading">
                    <span className="auth-label">{portal.title}</span>
                    <h2>{heading}</h2>
                    <p>{description}</p>
                </header>
                {children}
                <Link className="password-recovery-back" to={portal.loginPath}>
                    <ArrowLeft size={16} />
                    Back to {role === "therapist" ? "therapist" : "client"} login
                </Link>
            </section>
        </main>
    );
}

function ForgotPasswordForm({ role }) {
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const handleSubmit = async (event) => {
        event.preventDefault();
        setLoading(true);
        setMessage("");
        setError("");
        try {
            const result = await requestPasswordReset(role, email);
            setMessage(result.message);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <RecoveryShell
            role={role}
            heading="Forgot your password?"
            description="Enter the email address associated with your account. If an account exists, we’ll send password reset instructions."
        >
            <form onSubmit={handleSubmit}>
                <label htmlFor={`${role}-recovery-email`}>Email Address</label>
                <div className="input-group">
                    <Mail size={19} />
                    <input
                        id={`${role}-recovery-email`}
                        type="email"
                        autoComplete="email"
                        maxLength={254}
                        placeholder="you@example.com"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        required
                    />
                </div>
                {message && (
                    <p className="password-recovery-message" role="status">
                        {message}
                    </p>
                )}
                {error && (
                    <p className="auth-error" role="alert">{error}</p>
                )}
                <button
                    type="submit"
                    className="auth-button"
                    disabled={loading}
                >
                    {loading ? "Sending instructions..." : "Send reset link"}
                    {!loading && <ArrowRight size={18} />}
                </button>
            </form>
        </RecoveryShell>
    );
}

function ResetPasswordForm({ role }) {
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPasswords, setShowPasswords] = useState(false);
    const [loading, setLoading] = useState(false);
    const [resetSucceeded, setResetSucceeded] = useState(false);
    const [error, setError] = useState("");
    const token = new URLSearchParams(
        window.location.hash.replace(/^#/, "")
    ).get("token") || "";
    const validTokenShape = /^[a-f0-9]{64}$/i.test(token);

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (resetSucceeded || loading) return;
        setError("");
        if (!validTokenShape) {
            setError("This password reset link is invalid or expired. Request a new one.");
            return;
        }
        if (password !== confirmPassword) {
            setError("The passwords do not match.");
            return;
        }
        if (password.length < 8 || new TextEncoder().encode(password).length > 72) {
            setError("Password must contain at least 8 characters and be no more than 72 bytes.");
            return;
        }

        setLoading(true);
        try {
            await submitPasswordReset(role, token, password);
            setResetSucceeded(true);
            clearAccessToken(role);
            setPassword("");
            setConfirmPassword("");
            window.history.replaceState(
                null,
                "",
                `${window.location.pathname}${window.location.search}`
            );
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <RecoveryShell
            role={role}
            heading="Set a new password"
            description="Choose a new password for your UNFAZED account."
        >
            {resetSucceeded ? (
                <div className="password-recovery-complete" role="status">
                    <p>Your password has been updated successfully!</p>
                    <p>You can now sign in using your new password.</p>
                    <Link className="auth-button" to={PORTAL_COPY[role].loginPath}>
                        Go to {role === "therapist" ? "Therapist" : "Client"} Login
                        <ArrowRight size={18} />
                    </Link>
                </div>
            ) : !validTokenShape ? (
                <div className="password-recovery-invalid" role="alert">
                    <p>This password reset link is invalid or expired.</p>
                    <Link to={PORTAL_COPY[role].forgotPath}>
                        Request a new reset link
                    </Link>
                </div>
            ) : (
                <form onSubmit={handleSubmit}>
                    <label htmlFor={`${role}-new-password`}>New Password</label>
                    <div className="input-group password-recovery-input">
                        <Lock size={19} />
                        <input
                            id={`${role}-new-password`}
                            type={showPasswords ? "text" : "password"}
                            autoComplete="new-password"
                            maxLength={72}
                            minLength={8}
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            required
                        />
                        <button
                            type="button"
                            className="password-recovery-toggle"
                            onClick={() => setShowPasswords((shown) => !shown)}
                            aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
                        >
                            {showPasswords ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                    </div>
                    <label htmlFor={`${role}-confirm-password`}>
                        Confirm New Password
                    </label>
                    <div className="input-group password-recovery-input">
                        <Lock size={19} />
                        <input
                            id={`${role}-confirm-password`}
                            type={showPasswords ? "text" : "password"}
                            autoComplete="new-password"
                            maxLength={72}
                            minLength={8}
                            value={confirmPassword}
                            onChange={(event) => setConfirmPassword(event.target.value)}
                            required
                        />
                    </div>
                    {error && (
                        <p className="auth-error" role="alert">{error}</p>
                    )}
                    <button
                        type="submit"
                        className="auth-button"
                        disabled={loading}
                    >
                        {loading ? "Updating password..." : "Reset password"}
                        {!loading && <ArrowRight size={18} />}
                    </button>
                </form>
            )}
        </RecoveryShell>
    );
}

export function TherapistForgotPassword() {
    return <ForgotPasswordForm role="therapist" />;
}

export function TherapistResetPassword() {
    return <ResetPasswordForm role="therapist" />;
}

export function ClientForgotPassword() {
    return <ForgotPasswordForm role="client" />;
}

export function ClientResetPassword() {
    return <ResetPasswordForm role="client" />;
}
