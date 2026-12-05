
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { registerTherapist } from "../services/authService";
import { UserRound, Mail, Lock, ArrowRight } from "lucide-react";

function Register() {
    const navigate = useNavigate();

    const [formData, setFormData] = useState({
        name: "",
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
            const data = await registerTherapist(formData);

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
                    <h2>Create your account</h2>
                    <p>Start managing your practice with UNFAZED.</p>
                </div>

                <form onSubmit={handleSubmit}>
                    <label>Full Name</label>
                    <div className="input-group">
                        <UserRound size={19} />
                        <input
                            type="text"
                            name="name"
                            placeholder="Dr. Your Name"
                            value={formData.name}
                            onChange={handleChange}
                            required
                        />
                    </div>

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
                            placeholder="At least 8 characters"
                            value={formData.password}
                            onChange={handleChange}
                            minLength={8}
                            required
                        />
                    </div>

                    {error && <p className="auth-error">{error}</p>}

                    <button
                        type="submit"
                        className="auth-button"
                        disabled={loading}
                    >
                        {loading ? "Creating account..." : "Create Account"}
                        {!loading && <ArrowRight size={18} />}
                    </button>
                </form>

                <p className="auth-switch">
                    Already have an account?{" "}
                    <Link to="/login">Sign in</Link>
                </p>

                <p className="auth-footer">
                    Your practice. Your space. Your UNFAZED.
                </p>
            </div>
        </div>
    );
}

export default Register;
