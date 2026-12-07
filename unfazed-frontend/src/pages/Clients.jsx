
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    Users,
    UserPlus,
    Search,
    Trash2,
    RefreshCw,
    Pencil,
    X
} from "lucide-react";

import {
    getMyClients,
    createClient,
    updateClient,
    deleteClient
} from "../services/clientService";

function Clients() {
    const [clients, setClients] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [search, setSearch] = useState("");
    const [editingClient, setEditingClient] = useState(null);

    const [formData, setFormData] = useState({
        name: "",
        email: "",
        phone: "",
        status: "active"
    });

    const loadClients = async () => {
        try {
            const data = await getMyClients();
            setError("");
            setClients(data || []);

        } catch (err) {
            setError(err.message);

        } finally {
            setLoading(false);
        }
    };

    const refreshClients = () => {
        setLoading(true);
        setError("");
        loadClients();
    };

    useEffect(() => {
        // This effect initializes state from asynchronous API results.
        // oxlint-disable-next-line react/set-state-in-effect
        loadClients();
    }, []);

    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    const resetForm = () => {
        setFormData({
            name: "",
            email: "",
            phone: "",
            status: "active"
        });

        setEditingClient(null);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSuccess("");

        try {
            if (editingClient) {
                const updatedClient = await updateClient(
                    editingClient._id,
                    formData
                );

                setClients((previous) =>
                    previous.map((client) =>
                        client._id === updatedClient._id
                            ? updatedClient
                            : client
                    )
                );

                setSuccess("Client details updated successfully!");

            } else {
                const newClient = await createClient(formData);

                setClients((previous) => [
                    newClient,
                    ...previous
                ]);

                setSuccess("Client added successfully!");
            }

            resetForm();

        } catch (err) {
            setError(err.message);
        }
    };

    const handleEdit = (client) => {
        setEditingClient(client);

        setFormData({
            name: client.name,
            email: client.email,
            phone: client.phone || "",
            status: client.status || "active"
        });

        setError("");
        setSuccess("");
    };

    const handleDelete = async (id) => {
        const confirmed = window.confirm(
            "Are you sure you want to delete this client?"
        );

        if (!confirmed) return;

        try {
            await deleteClient(id);

            setClients((previous) =>
                previous.filter((client) => client._id !== id)
            );

            if (editingClient?._id === id) {
                resetForm();
            }

            setSuccess("Client deleted successfully!");
            setError("");

        } catch (err) {
            setError(err.message);
        }
    };

    const filteredClients = clients.filter((client) =>
        `${client.name} ${client.email}`
            .toLowerCase()
            .includes(search.toLowerCase())
    );

    return (
        <div className="clients-page">

            {/* HEADER */}
            <div className="clients-header">
                <div>
                    <h1>Client Management</h1>
                    <p>Manage and organize your therapy clients.</p>
                </div>

                <button className="refresh-btn" onClick={refreshClients}>
                    <RefreshCw size={17} />
                    Refresh
                </button>
            </div>

            {/* STATISTICS */}
            <div className="client-stats">

                <div className="client-stat-card">
                    <Users size={25} />

                    <div>
                        <h2>{clients.length}</h2>
                        <p>Total Clients</p>
                    </div>
                </div>

                <div className="client-stat-card">
                    <UserPlus size={25} />

                    <div>
                        <h2>
                            {clients.filter(
                                (client) => client.status === "active"
                            ).length}
                        </h2>
                        <p>Active Clients</p>
                    </div>
                </div>

            </div>

            {/* MESSAGES */}
            {error && (
                <div className="client-error">
                    {error}
                    {error.includes("plan allows") && (
                        <Link to="/subscription" className="client-limit-upgrade-link">
                            View subscription plans
                        </Link>
                    )}
                </div>
            )}

            {success && (
                <div className="client-success">{success}</div>
            )}

            <div className="client-content">

                {/* ADD / EDIT FORM */}
                <div className="client-form-card">

                    <div className="client-form-heading">
                        <h2>
                            {editingClient
                                ? "Edit Client"
                                : "Add New Client"}
                        </h2>

                        {editingClient && (
                            <button
                                type="button"
                                className="cancel-edit-btn"
                                onClick={resetForm}
                                title="Cancel editing"
                            >
                                <X size={19} />
                            </button>
                        )}
                    </div>

                    <p>
                        {editingClient
                            ? "Update your client's information."
                            : "Enter your client's basic information."}
                    </p>

                    <form onSubmit={handleSubmit}>

                        <label>Full Name</label>

                        <input
                            type="text"
                            name="name"
                            placeholder="Enter client name"
                            value={formData.name}
                            onChange={handleChange}
                            maxLength={100}
                            required
                        />

                        <label>Email Address</label>

                        <input
                            type="email"
                            name="email"
                            placeholder="Enter email address"
                            value={formData.email}
                            onChange={handleChange}
                            maxLength={254}
                            required
                        />

                        <label>Phone Number</label>

                        <input
                            type="tel"
                            name="phone"
                            placeholder="Enter phone number"
                            value={formData.phone}
                            onChange={handleChange}
                        />

                        {editingClient && (
                            <>
                                <label>Client Status</label>

                                <select
                                    name="status"
                                    value={formData.status}
                                    onChange={handleChange}
                                >
                                    <option value="active">Active</option>
                                    <option value="inactive">Inactive</option>
                                </select>
                            </>
                        )}

                        <button
                            type="submit"
                            className="add-client-btn"
                        >
                            {editingClient ? (
                                <>
                                    <Pencil size={18} />
                                    Update Client
                                </>
                            ) : (
                                <>
                                    <UserPlus size={18} />
                                    Add Client
                                </>
                            )}
                        </button>

                    </form>
                </div>

                {/* CLIENT LIST */}
                <div className="client-list-card">

                    <div className="client-list-header">

                        <div>
                            <h2>Your Clients</h2>
                            <p>{clients.length} clients registered</p>
                        </div>

                        <div className="client-search">
                            <Search size={17} />

                            <input
                                type="text"
                                placeholder="Search clients..."
                                value={search}
                                onChange={(e) =>
                                    setSearch(e.target.value)
                                }
                            />
                        </div>

                    </div>

                    {loading ? (
                        <p className="client-empty">
                            Loading clients...
                        </p>
                    ) : filteredClients.length === 0 ? (
                        <p className="client-empty">
                            {clients.length === 0
                                ? "No clients added yet."
                                : "No matching clients found."}
                        </p>
                    ) : (

                        <div className="client-table-wrapper">

                            <table className="client-table">

                                <thead>
                                    <tr>
                                        <th>Client</th>
                                        <th>Email</th>
                                        <th>Phone</th>
                                        <th>Status</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {filteredClients.map((client) => (

                                        <tr key={client._id}>

                                            {/* CLICK CLIENT NAME TO OPEN PROFILE */}
                                            <td>
                                                <Link
                                                    to={`/clients/${client._id}`}
                                                    className="client-name-link"
                                                >
                                                    {client.name}
                                                </Link>
                                            </td>

                                            <td>{client.email}</td>

                                            <td>
                                                {client.phone || "—"}
                                            </td>

                                            <td>
                                                <span className={`client-status ${client.status}`}>
                                                    {client.status}
                                                </span>
                                            </td>

                                            <td>
                                                <div className="client-actions">

                                                    <button
                                                        className="edit-client-btn"
                                                        onClick={() =>
                                                            handleEdit(client)
                                                        }
                                                        title="Edit client"
                                                    >
                                                        <Pencil size={17} />
                                                    </button>

                                                    <button
                                                        className="delete-client-btn"
                                                        onClick={() =>
                                                            handleDelete(client._id)
                                                        }
                                                        title="Delete client"
                                                    >
                                                        <Trash2 size={17} />
                                                    </button>

                                                </div>
                                            </td>

                                        </tr>

                                    ))}
                                </tbody>

                            </table>

                        </div>
                    )}

                </div>

            </div>

        </div>
    );
}

export default Clients;
