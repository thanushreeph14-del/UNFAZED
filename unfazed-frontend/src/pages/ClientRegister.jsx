
import { useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
    ShieldCheck,
    Lock,
    ArrowLeft,
    UserRound
} from "lucide-react";

import { registerClient } from "../services/clientAuthService";

function ClientRegister() {
    const { token } = useParams();
    const navigate = useNavigate();

    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");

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

            setSuccess(
                data.message || "Account created successfully!"
            );

            setTimeout(() => {
                navigate("/client-login", { replace: true });
            }, 1500);

        } catch (err) {
            setError(
                err.message || "Unable to create your account."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="client-invitation-page">

            <div className="client-invitation-card">

                <div className="client-invitation-logo">
                    UNFAZED
                </div>

                <div className="invitation-status">

                    <ShieldCheck
                        size={48}
                        className="invitation-success-icon"
                    />

                    <h1>Create Your Account</h1>

                    <p>
                        Welcome! Set a secure password to access
                        your personal client portal.
                    </p>

                </div>

                <form
                    className="client-register-form"
                    onSubmit={handleRegister}
                >

                    <div className="client-register-field">

                        <label>
                            <Lock size={17} />
                            Create Password
                        </label>

                        <input
                            type="password"
                            placeholder="Enter at least 8 characters"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            minLength={8}
                            required
                            autoComplete="new-password"
                        />

                    </div>

                    <div className="client-register-field">

                        <label>
                            <Lock size={17} />
                            Confirm Password
                        </label>

                        <input
                            type="password"
                            placeholder="Re-enter your password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            required
                            autoComplete="new-password"
                        />

                    </div>

                    {error && (
                        <p className="client-error">
                            {error}
                        </p>
                    )}

                    {success && (
                        <p className="client-success">
                            {success}
                        </p>
                    )}

                    <button
                        type="submit"
                        className="intake-open-button client-register-button"
                        disabled={loading}
                    >
                        {loading
                            ? "Creating Account..."
                            : "Create My Account"}
                    </button>

                </form>

                <div className="client-register-footer">

                    <Link to="/client-login">
                        Already registered? Sign in
                    </Link>

                </div>

            </div>

        </div>
    );
}

export default ClientRegister;
