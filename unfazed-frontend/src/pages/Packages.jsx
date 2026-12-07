
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
    ArrowLeft,
    Package,
    Plus,
    Pencil,
    Trash2,
    X,
    CheckCircle2,
    AlertCircle,
    IndianRupee,
    CalendarDays,
    Layers
} from "lucide-react";

import {
    createPackage,
    getMyPackages,
    updatePackage,
    deletePackage
} from "../services/packageService";

const emptyForm = {
    name: "",
    description: "",
    price: "",
    sessions: "",
    validityDays: ""
};

function Packages() {
    const [packages, setPackages] = useState([]);
    const [form, setForm] = useState(emptyForm);

    const [editingId, setEditingId] = useState(null);
    const [showForm, setShowForm] = useState(false);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const fetchPackages = async () => {
        try {
            const data = await getMyPackages();
            setError("");
            setPackages(data.packages || []);
        } catch (err) {
            setError(err.message || "Unable to load packages");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        // This effect initializes state from asynchronous API results.
        // oxlint-disable-next-line react/set-state-in-effect
        fetchPackages();
    }, []);

    const handleChange = (event) => {
        const { name, value } = event.target;

        setForm((previous) => ({
            ...previous,
            [name]: value
        }));
    };

    const openCreateForm = () => {
        setForm(emptyForm);
        setEditingId(null);
        setError("");
        setMessage("");
        setShowForm(true);
    };

    const openEditForm = (item) => {
        setForm({
            name: item.name,
            description: item.description,
            price: String(item.price),
            sessions: String(item.sessions),
            validityDays: String(item.validityDays)
        });

        setEditingId(item._id);
        setError("");
        setMessage("");
        setShowForm(true);
    };

    const closeForm = () => {
        setShowForm(false);
        setEditingId(null);
        setForm(emptyForm);
    };

    const handleSubmit = async (event) => {
        event.preventDefault();

        setError("");
        setMessage("");

        const price = Number(form.price);
        const sessions = Number(form.sessions);
        const validityDays = Number(form.validityDays);

        if (
            !form.name.trim() ||
            !form.description.trim() ||
            form.price === "" ||
            form.sessions === "" ||
            form.validityDays === ""
        ) {
            setError("Please fill in all package details");
            return;
        }

        if (
            !Number.isFinite(price) ||
            price < 0 ||
            !Number.isInteger(sessions) ||
            sessions < 1 ||
            !Number.isInteger(validityDays) ||
            validityDays < 1
        ) {
            setError(
                "Enter a valid price, number of sessions and validity"
            );
            return;
        }

        const packageData = {
            name: form.name.trim(),
            description: form.description.trim(),
            price,
            sessions,
            validityDays
        };

        try {
            setSaving(true);

            if (editingId) {
                await updatePackage(editingId, packageData);
                setMessage("Package updated successfully");
            } else {
                await createPackage(packageData);
                setMessage("Package created successfully");
            }

            closeForm();
            await fetchPackages();

        } catch (err) {
            setError(err.message || "Unable to save package");
        } finally {
            setSaving(false);
        }
    };

    const handleToggleStatus = async (item) => {
        setError("");
        setMessage("");

        try {
            await updatePackage(item._id, {
                isActive: !item.isActive
            });

            setMessage(
                item.isActive
                    ? "Package deactivated successfully"
                    : "Package activated successfully"
            );

            await fetchPackages();

        } catch (err) {
            setError(err.message || "Unable to update package status");
        }
    };

    const handleDelete = async (item) => {
        const confirmed = window.confirm(
            `Are you sure you want to delete "${item.name}"?`
        );

        if (!confirmed) return;

        setError("");
        setMessage("");

        try {
            await deletePackage(item._id);
            setMessage("Package deleted successfully");
            await fetchPackages();

        } catch (err) {
            setError(err.message || "Unable to delete package");
        }
    };

    return (
        <div className="packages-page">
            <div className="packages-header">
                <div>
                    <Link to="/dashboard" className="packages-back-link">
                        <ArrowLeft size={18} />
                        Back to Dashboard
                    </Link>

                    <h1>Packages & Pricing</h1>

                    <p>
                        Create and manage your therapy packages
                        for clients.
                    </p>
                </div>

                <button
                    className="packages-create-button"
                    onClick={openCreateForm}
                >
                    <Plus size={18} />
                    Create Package
                </button>
            </div>

            {(message || error) && (
                <div
                    className={`packages-alert ${
                        error ? "error" : "success"
                    }`}
                >
                    {error ? (
                        <AlertCircle size={18} />
                    ) : (
                        <CheckCircle2 size={18} />
                    )}

                    <span>{error || message}</span>
                </div>
            )}

            {showForm && (
                <div className="packages-form-card">
                    <div className="packages-form-heading">
                        <div>
                            <h2>
                                {editingId
                                    ? "Edit Package"
                                    : "Create New Package"}
                            </h2>

                            <p>
                                Enter the package details below.
                            </p>
                        </div>

                        <button
                            type="button"
                            className="packages-close-button"
                            onClick={closeForm}
                        >
                            <X size={20} />
                        </button>
                    </div>

                    <form onSubmit={handleSubmit}>
                        <div className="packages-form-grid">
                            <div className="packages-field">
                                <label>Package Name</label>

                                <input
                                    type="text"
                                    name="name"
                                    placeholder="e.g. Starter Therapy Plan"
                                    value={form.name}
                                    onChange={handleChange}
                                    maxLength={100}
                                    required
                                />
                            </div>

                            <div className="packages-field">
                                <label>Price (₹)</label>

                                <input
                                    type="number"
                                    name="price"
                                    placeholder="e.g. 3000"
                                    value={form.price}
                                    onChange={handleChange}
                                    min="0"
                                    step="0.01"
                                    required
                                />
                            </div>

                            <div className="packages-field packages-field-full">
                                <label>Description</label>

                                <textarea
                                    name="description"
                                    placeholder="Describe what this package includes..."
                                    value={form.description}
                                    onChange={handleChange}
                                    maxLength={1000}
                                    rows={4}
                                    required
                                />
                            </div>

                            <div className="packages-field">
                                <label>Number of Sessions</label>

                                <input
                                    type="number"
                                    name="sessions"
                                    placeholder="e.g. 5"
                                    value={form.sessions}
                                    onChange={handleChange}
                                    min="1"
                                    step="1"
                                    required
                                />
                            </div>

                            <div className="packages-field">
                                <label>Validity (Days)</label>

                                <input
                                    type="number"
                                    name="validityDays"
                                    placeholder="e.g. 30"
                                    value={form.validityDays}
                                    onChange={handleChange}
                                    min="1"
                                    step="1"
                                    required
                                />
                            </div>
                        </div>

                        <div className="packages-form-actions">
                            <button
                                type="button"
                                className="packages-cancel-button"
                                onClick={closeForm}
                                disabled={saving}
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                className="packages-save-button"
                                disabled={saving}
                            >
                                {saving
                                    ? "Saving..."
                                    : editingId
                                        ? "Update Package"
                                        : "Create Package"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            <div className="packages-list-heading">
                <div>
                    <h2>Your Packages</h2>
                    <p>
                        {packages.length} package
                        {packages.length === 1 ? "" : "s"} created
                    </p>
                </div>
            </div>

            {loading ? (
                <div className="packages-empty-state">
                    <p>Loading packages...</p>
                </div>
            ) : packages.length === 0 ? (
                <div className="packages-empty-state">
                    <Package size={42} />

                    <h3>No packages created yet</h3>

                    <p>
                        Create your first therapy package
                        to get started.
                    </p>

                    <button
                        className="packages-create-button"
                        onClick={openCreateForm}
                    >
                        <Plus size={18} />
                        Create Your First Package
                    </button>
                </div>
            ) : (
                <div className="packages-grid">
                    {packages.map((item) => (
                        <div
                            className="package-card"
                            key={item._id}
                        >
                            <div className="package-card-top">
                                <div className="package-card-icon">
                                    <Package size={22} />
                                </div>

                                <span
                                    className={`package-status ${
                                        item.isActive
                                            ? "active"
                                            : "inactive"
                                    }`}
                                >
                                    {item.isActive
                                        ? "Active"
                                        : "Inactive"}
                                </span>
                            </div>

                            <h3>{item.name}</h3>

                            <p className="package-description">
                                {item.description}
                            </p>

                            <div className="package-price">
                                <IndianRupee size={22} />
                                {Number(item.price).toLocaleString("en-IN")}
                            </div>

                            <div className="package-details">
                                <div>
                                    <Layers size={17} />
                                    <span>
                                        {item.sessions} Sessions
                                    </span>
                                </div>

                                <div>
                                    <CalendarDays size={17} />
                                    <span>
                                        Valid for {item.validityDays} days
                                    </span>
                                </div>
                            </div>

                            <div className="package-card-actions">
                                <button
                                    className="package-edit-button"
                                    onClick={() => openEditForm(item)}
                                >
                                    <Pencil size={16} />
                                    Edit
                                </button>

                                <button
                                    className="package-status-button"
                                    onClick={() => handleToggleStatus(item)}
                                >
                                    {item.isActive
                                        ? "Deactivate"
                                        : "Activate"}
                                </button>

                                <button
                                    className="package-delete-button"
                                    onClick={() => handleDelete(item)}
                                    title="Delete package"
                                >
                                    <Trash2 size={17} />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

export default Packages;
