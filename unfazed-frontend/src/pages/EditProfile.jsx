
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getMyProfile, updateMyProfile } from "../services/therapistService";

function EditProfile() {
    const navigate = useNavigate();

    const [formData, setFormData] = useState({
        name: "",
        bio: "",
        specializations: "",
        languages: ""
    });

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    useEffect(() => {
        const loadProfile = async () => {
            try {
                const profile = await getMyProfile();

                setFormData({
                    name: profile.name || "",
                    bio: profile.bio || "",
                    specializations: (profile.specializations || []).join(", "),
                    languages: (profile.languages || []).join(", ")
                });
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        };

        loadProfile();
    }, []);

    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        setSaving(true);
        setMessage("");
        setError("");

        try {
            const updatedProfile = await updateMyProfile({
                name: formData.name,
                bio: formData.bio,
                specializations: formData.specializations
                    .split(",")
                    .map(item => item.trim())
                    .filter(Boolean),
                languages: formData.languages
                    .split(",")
                    .map(item => item.trim())
                    .filter(Boolean)
            });

            localStorage.setItem(
                "unfazedTherapist",
                JSON.stringify(updatedProfile)
            );

            setMessage("Profile updated successfully!");

        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <div className="profile-page">Loading profile...</div>;
    }

    return (
        <div className="profile-page">
            <div className="profile-form-card">
                <h1>Edit Your Profile</h1>
                <p>Keep your professional information up to date.</p>

                <form onSubmit={handleSubmit}>
                    <label>Full Name</label>
                    <input
                        type="text"
                        name="name"
                        value={formData.name}
                        onChange={handleChange}
                        required
                    />

                    <label>Professional Bio</label>
                    <textarea
                        name="bio"
                        value={formData.bio}
                        onChange={handleChange}
                        placeholder="Tell clients about your professional experience..."
                        rows="5"
                    />

                    <label>Specializations</label>
                    <input
                        type="text"
                        name="specializations"
                        value={formData.specializations}
                        onChange={handleChange}
                        placeholder="Anxiety, Stress Management"
                    />

                    <small>Separate specializations using commas.</small>

                    <label>Languages</label>
                    <input
                        type="text"
                        name="languages"
                        value={formData.languages}
                        onChange={handleChange}
                        placeholder="English, Kannada, Hindi"
                    />

                    <small>Separate languages using commas.</small>

                    {message && (
                        <p className="profile-success">{message}</p>
                    )}

                    {error && (
                        <p className="profile-error">{error}</p>
                    )}

                    <div className="profile-actions">
                        <button type="submit" disabled={saving}>
                            {saving ? "Saving..." : "Save Changes"}
                        </button>

                        <button
                            type="button"
                            className="cancel-button"
                            onClick={() => navigate("/dashboard")}
                        >
                            Cancel
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default EditProfile;
