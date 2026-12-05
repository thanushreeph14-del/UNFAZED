
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { loginTherapist } from "../services/authService";
import { Mail, Lock, ArrowRight } from "lucide-react";

function Login() {
    const navigate = useNavigate();

    const [formData, setFormData] = useState({
        email: "",
        password: ""
    });

    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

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

            localStorage.setItem("unfazedToken", data.token);
            localStorage.setItem(
                "unfazedTherapist",
                JSON.stringify(data.therapist)
            );

            navigate("/dashboard");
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
                    <div className="input-group">
                        <Lock size={19} />
                        <input
                            type="password"
                            name="password"
                            placeholder="Enter your password"
                            value={formData.password}
                            onChange={handleChange}
                            required
                        />
                    </div>

                    {error && <p className="auth-error">{error}</p>}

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
