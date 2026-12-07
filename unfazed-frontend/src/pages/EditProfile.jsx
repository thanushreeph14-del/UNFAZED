
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getMyProfile, updateMyProfile } from "../services/therapistService";

function EditProfile() {
    const navigate = useNavigate();

    const [formData, setFormData] = useState({
        name: "",
        bio: "",
        specializations: "",
        languages: "",
        profileImage: "",
        publicEmail: "",
        publicPhone: "",
        isPublished: false,
        slug: ""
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
                    languages: (profile.languages || []).join(", "),
                    profileImage: profile.profileImage || "",
                    publicEmail: profile.publicEmail || "",
                    publicPhone: profile.publicPhone || "",
                    isPublished: profile.isPublished === true,
                    slug: profile.slug || ""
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
                    .filter(Boolean),
                profileImage: formData.profileImage,
                publicEmail: formData.publicEmail,
                publicPhone: formData.publicPhone,
                isPublished: formData.isPublished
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

                    <h2 className="profile-section-heading">Public profile</h2>
                    <p className="profile-public-note">
                        Only information you add here is shown publicly. Your account email
                        remains private unless you enter a separate public email.
                    </p>

                    <label htmlFor="profileImage">Profile photo URL</label>
                    <input
                        id="profileImage"
                        type="url"
                        name="profileImage"
                        value={formData.profileImage}
                        onChange={handleChange}
                        maxLength="2048"
                        placeholder="https://example.com/your-photo.jpg"
                    />
                    <small>Use a secure HTTPS image URL.</small>

                    <label htmlFor="publicEmail">Public contact email (optional)</label>
                    <input
                        id="publicEmail"
                        type="email"
                        name="publicEmail"
                        value={formData.publicEmail}
                        onChange={handleChange}
                        maxLength="254"
                        placeholder="contact@example.com"
                    />

                    <label htmlFor="publicPhone">Public contact phone (optional)</label>
                    <input
                        id="publicPhone"
                        type="tel"
                        name="publicPhone"
                        value={formData.publicPhone}
                        onChange={handleChange}
                        maxLength="32"
                        placeholder="+1 555 123 4567"
                    />

                    <label className="profile-publish-toggle">
                        <input
                            type="checkbox"
                            name="isPublished"
                            checked={formData.isPublished}
                            onChange={(event) => setFormData((previous) => ({
                                ...previous,
                                isPublished: event.target.checked
                            }))}
                        />
                        <span>Publish my profile in the public therapist directory</span>
                    </label>
                    <small>
                        Unpublished profiles are not visible in search or through their public link.
                    </small>
                    {formData.isPublished && formData.slug && (
                        <Link
                            className="profile-public-link"
                            to={`/therapist/${encodeURIComponent(formData.slug)}`}
                            target="_blank"
                            rel="noreferrer"
                        >
                            Preview public profile
                        </Link>
                    )}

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
