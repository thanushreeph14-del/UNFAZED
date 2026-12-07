
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import {
    Lock,
    Mail,
    Eye,
    EyeOff,
    ShieldCheck,
    ArrowRight,
    Sparkles
} from "lucide-react";

import { loginClient } from "../services/clientAuthService";
import "./ClientLogin.css";

function ClientLogin() {
    const navigate = useNavigate();
    const location = useLocation();

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const handleLogin = async (e) => {
        e.preventDefault();
        setError("");

        try {
            setLoading(true);

            const data = await loginClient(email, password);

            localStorage.setItem(
                "unfazedClient",
                JSON.stringify(data.client)
            );

            navigate("/client-dashboard", { replace: true });

        } catch (err) {
            setError(
                err.message || "Unable to log in. Please try again."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="unfazed-client-login">

            <div className="client-login-decoration decoration-one" />
            <div className="client-login-decoration decoration-two" />

            <section className="client-login-card">

                <div className="client-login-brand">
                    <div className="client-login-brand-icon">
                        <Sparkles size={21} />
                    </div>

                    <span>UNFAZED</span>
                    <small>YOUR SPACE. YOUR JOURNEY.</small>
                </div>

                <div className="client-login-divider" />

                <div className="client-login-heading">

                    <div className="client-login-shield">
                        <ShieldCheck size={30} />
                    </div>

                    <p className="client-login-eyebrow">
                        WELCOME BACK
                    </p>

                    <h1>Your Personal Space</h1>

                    <p className="client-login-description">
                        Sign in to continue your wellness journey
                        in a safe and supportive space.
                    </p>

                </div>

                <form
                    className="client-login-form"
                    onSubmit={handleLogin}
                >
                    {location.state?.logoutNotice && (
                        <div className="client-login-error" role="status">
                            {location.state.logoutNotice}
                        </div>
                    )}

                    <div className="client-login-field">

                        <label htmlFor="client-email">
                            Email Address
                        </label>

                        <div className="client-login-input-wrapper">
                            <Mail size={19} />

                            <input
                                id="client-email"
                                type="email"
                                placeholder="Enter your registered email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                                autoComplete="email"
                            />
                        </div>

                    </div>

                    <div className="client-login-field">

                        <label htmlFor="client-password">
                            Password
                        </label>

                        <div className="client-login-input-wrapper">
                            <Lock size={19} />

                            <input
                                id="client-password"
                                type={showPassword ? "text" : "password"}
                                placeholder="Enter your password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                autoComplete="current-password"
                            />

                            <button
                                type="button"
                                className="client-login-eye"
                                onClick={() => setShowPassword(!showPassword)}
                                aria-label={
                                    showPassword
                                        ? "Hide password"
                                        : "Show password"
                                }
                            >
                                {showPassword
                                    ? <EyeOff size={19} />
                                    : <Eye size={19} />}
                            </button>
                        </div>

                    </div>
                    <p className="client-login-forgot">
                        <Link to="/client-forgot-password">
                            Forgot Password?
                        </Link>
                    </p>

                    {error && (
                        <div className="client-login-error">
                            {error}
                        </div>
                    )}

                    <button
                        type="submit"
                        className="client-login-submit"
                        disabled={loading}
                    >
                        {loading ? (
                            "Signing you in..."
                        ) : (
                            <>
                                Sign In
                                <ArrowRight size={19} />
                            </>
                        )}
                    </button>

                </form>

                <div className="client-login-security">
                    <ShieldCheck size={16} />
                    <span>Your personal information stays protected.</span>
                </div>

                <div className="client-login-footer">
                    <span>Are you a therapist?</span>
                    <Link to="/login">
                        Therapist Login
                    </Link>
                </div>

            </section>

            <p className="client-login-bottom-text">
                TAKE YOUR TIME. YOU ARE IN A SAFE SPACE.
            </p>

        </main>
    );
}

export default ClientLogin;
