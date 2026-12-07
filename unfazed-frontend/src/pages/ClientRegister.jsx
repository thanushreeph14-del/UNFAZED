
import { useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
    ShieldCheck,
    Lock,
    UserRound,
    Eye,
    EyeOff,
    ArrowRight
} from "lucide-react";

import { registerClient } from "../services/clientAuthService";

function ClientRegister() {
    const { token } = useParams();
    const navigate = useNavigate();

    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");

    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const handleRegister = async (e) => {
        e.preventDefault();

        setError("");
        setSuccess("");

        if (password.length < 8) {
            setError("Password must contain at least 8 characters.");
            return;
        }

        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        try {
            setLoading(true);

            const data = await registerClient(token, password);

            setSuccess(data.message || "Account created successfully!");

            setTimeout(() => {
                navigate("/client-login", { replace: true });
            }, 1500);

        } catch (err) {
            setError(err.message || "Unable to create your account.");
        } finally {
            setLoading(false);
        }
    };

    if (!token) {
        return (
            <div className="cr-page">
                <div className="cr-card cr-no-token">
                    <div className="cr-logo">UNFAZED<span>.</span></div>

                    <div className="cr-icon">
                        <UserRound size={34} />
                    </div>

                    <h1>Client accounts are invitation-only</h1>

                    <p>
                        Ask your therapist to send you a secure invitation
                        link. You can use that link to create your client account.
                    </p>

                    <Link to="/client-login" className="cr-primary-button">
                        Go to Client Login <ArrowRight size={18} />
                    </Link>

                    <Link to="/" className="cr-back-link">
                        Choose a portal
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="cr-page">
            <main className="cr-card">

                <div className="cr-logo">
                    UNFAZED<span>.</span>
                </div>

                <div className="cr-icon">
                    <ShieldCheck size={36} />
                </div>

                <div className="cr-heading">
                    <span className="cr-eyebrow">CLIENT PORTAL</span>
                    <h1>Create Your Account</h1>
                    <p>
                        Welcome! Set a secure password to access
                        your personal client portal.
                    </p>
                </div>

                <form className="cr-form" onSubmit={handleRegister}>

                    <div className="cr-field">
                        <label htmlFor="client-password">
                            Create Password
                        </label>

                        <div className="cr-input-wrapper">
                            <Lock size={19} className="cr-input-icon" />

                            <input
                                id="client-password"
                                type={showPassword ? "text" : "password"}
                                placeholder="Enter at least 8 characters"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                minLength={8}
                                required
                                autoComplete="new-password"
                            />

                            <button
                                type="button"
                                className="cr-toggle"
                                onClick={() => setShowPassword((prev) => !prev)}
                                aria-label={showPassword ? "Hide password" : "Show password"}
                                title={showPassword ? "Hide password" : "Show password"}
                            >
                                {showPassword
                                    ? <EyeOff size={19} />
                                    : <Eye size={19} />}
                            </button>
                        </div>

                        <small>Use at least 8 characters.</small>
                    </div>

                    <div className="cr-field">
                        <label htmlFor="client-confirm-password">
                            Confirm Password
                        </label>

                        <div className="cr-input-wrapper">
                            <Lock size={19} className="cr-input-icon" />

                            <input
                                id="client-confirm-password"
                                type={showConfirmPassword ? "text" : "password"}
                                placeholder="Re-enter your password"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                required
                                autoComplete="new-password"
                            />

                            <button
                                type="button"
                                className="cr-toggle"
                                onClick={() => setShowConfirmPassword((prev) => !prev)}
                                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                                title={showConfirmPassword ? "Hide password" : "Show password"}
                            >
                                {showConfirmPassword
                                    ? <EyeOff size={19} />
                                    : <Eye size={19} />}
                            </button>
                        </div>
                    </div>

                    {error && (
                        <div className="cr-message cr-error" role="alert">
                            {error}
                        </div>
                    )}

                    {success && (
                        <div className="cr-message cr-success" role="status">
                            <ShieldCheck size={18} />
                            {success}
                        </div>
                    )}

                    <button
                        type="submit"
                        className="cr-primary-button cr-submit"
                        disabled={loading}
                    >
                        {loading ? "Creating Account..." : "Create My Account"}
                        {!loading && <ArrowRight size={18} />}
                    </button>

                </form>

                <div className="cr-footer">
                    <p>
                        Already registered?{" "}
                        <Link to="/client-login">Sign in</Link>
                    </p>

                    <span>Your privacy. Your journey. Your UNFAZED.</span>
                </div>

            </main>
        </div>
    );
}

export default ClientRegister;
