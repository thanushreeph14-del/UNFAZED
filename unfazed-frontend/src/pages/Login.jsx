
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { loginTherapist } from "../services/authService";
import { Mail, Lock, ArrowRight, Eye, EyeOff } from "lucide-react";

function Login() {
    const navigate = useNavigate();
    const location = useLocation();

    const [formData, setFormData] = useState({
        email: "",
        password: ""
    });

    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setLoading(true);

        try {
            const data = await loginTherapist(formData);

            localStorage.setItem(
                "unfazedTherapist",
                JSON.stringify(data.therapist)
            );

            // Replace login history after successful login
            navigate("/dashboard", { replace: true });

        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-page">
            <div className="auth-brand">
                <h1>UNFAZED<span>.</span></h1>
                <p>Care begins with connection.</p>
            </div>

            <div className="auth-card">
                <div className="auth-heading">
                    <span className="auth-label">THERAPIST PORTAL</span>
                    <h2>Welcome back</h2>
                    <p>Sign in to continue managing your practice.</p>
                </div>

                <form onSubmit={handleSubmit}>
                    {location.state?.logoutNotice && (
                        <p className="auth-error" role="status">
                            {location.state.logoutNotice}
                        </p>
                    )}

                    <label>Email Address</label>

                    <div className="input-group">
                        <Mail size={19} />
                        <input
                            type="email"
                            name="email"
                            placeholder="you@example.com"
                            value={formData.email}
                            onChange={handleChange}
                            required
                        />
                    </div>

                    <label>Password</label>

                    <div className="input-group password-input-group">
                        <Lock size={19} />

                        <input
                            type={showPassword ? "text" : "password"}
                            name="password"
                            placeholder="Enter your password"
                            value={formData.password}
                            onChange={handleChange}
                            required
                        />

                        <button
                            type="button"
                            className="password-toggle"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={
                                showPassword
                                    ? "Hide password"
                                    : "Show password"
                            }
                            title={
                                showPassword
                                    ? "Hide password"
                                    : "Show password"
                            }
                        >
                            {showPassword ? (
                                <EyeOff size={19} />
                            ) : (
                                <Eye size={19} />
                            )}
                        </button>
                    </div>

                    <p className="auth-forgot">
                        <Link to="/forgot-password">
                            Forgot Password?
                        </Link>
                    </p>

                    {error && (
                        <p className="auth-error">{error}</p>
                    )}

                    <button
                        type="submit"
                        className="auth-button"
                        disabled={loading}
                    >
                        {loading ? "Signing in..." : "Sign In"}
                        {!loading && <ArrowRight size={18} />}
                    </button>
                </form>

                <p className="auth-switch">
                    Don't have an account?{" "}
                    <Link to="/register">Create account</Link>
                </p>

                <p className="auth-footer">
                    Your practice. Your space. Your UNFAZED.
                </p>
            </div>
        </div>
    );
}

export default Login;
