
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    CalendarDays,
    Plus,
    Clock,
    User,
    Video,
    MapPin,
    ArrowLeft,
    CheckCircle,
    XCircle
} from "lucide-react";

import {
    getAppointments,
    createAppointment,
    updateAppointmentStatus
} from "../services/appointmentService";

import { getMyClients } from "../services/clientService";

function Appointments() {
    const [appointments, setAppointments] = useState([]);
    const [clients, setClients] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [showForm, setShowForm] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [formData, setFormData] = useState({
        clientId: "",
        title: "Therapy Session",
        appointmentDate: "",
        endDate: "",
        appointmentType: "online",
        notes: ""
    });

    const loadData = async () => {
        try {
            const [appointmentData, clientData] = await Promise.all([
                getAppointments(),
                getMyClients()
            ]);

            setError("");
            setAppointments(appointmentData || []);
            setClients(clientData || []);

        } catch (err) {
            setError(err.message || "Unable to load appointments");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        // This effect initializes state from asynchronous API results.
        // oxlint-disable-next-line react/set-state-in-effect
        loadData();
    }, []);

    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    const handleCreateAppointment = async (e) => {
        e.preventDefault();

        try {
            setSaving(true);
            setError("");
            setSuccess("");

            await createAppointment({
                ...formData,
                appointmentDate: new Date(formData.appointmentDate).toISOString(),
                endDate: new Date(formData.endDate).toISOString(),
                timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
            });

            setSuccess("Appointment scheduled successfully!");

            setFormData({
                clientId: "",
                title: "Therapy Session",
                appointmentDate: "",
                endDate: "",
                appointmentType: "online",
                notes: ""
            });

            setShowForm(false);
            await loadData();

        } catch (err) {
            setError(err.message || "Unable to schedule appointment");
        } finally {
            setSaving(false);
        }
    };

    const handleStatusUpdate = async (id, status) => {
        try {
            setError("");
            setSuccess("");

            await updateAppointmentStatus(id, status);

            setSuccess(`Appointment marked as ${status}.`);

            await loadData();

        } catch (err) {
            setError(err.message || "Unable to update appointment");
        }
    };

    const formatDate = (date) => {
        return new Date(date).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric"
        });
    };

    const formatTime = (date) => {
        return new Date(date).toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit"
        });
    };

    return (
        <div className="appointments-page">
            <div className="appointments-container">

                <div className="appointments-topbar">
                    <Link to="/dashboard" className="appointments-back">
                        <ArrowLeft size={18} />
                        Dashboard
                    </Link>
                </div>

                <div className="appointments-header">
                    <div>
                        <span className="appointments-eyebrow">
                            PRACTICE MANAGEMENT
                        </span>

                        <h1>Appointments</h1>

                        <p>
                            Manage your therapy sessions in one place.
                        </p>
                    </div>

                    <button
                        className="appointment-add-button"
                        onClick={() => setShowForm(!showForm)}
                    >
                        <Plus size={18} />
                        Schedule Session
                    </button>
                </div>

                {error && (
                    <div className="appointment-message error">
                        {error}
                    </div>
                )}

                {success && (
                    <div className="appointment-message success">
                        {success}
                    </div>
                )}

                {showForm && (
                    <form
                        className="appointment-form"
                        onSubmit={handleCreateAppointment}
                    >
                        <h2>Schedule a New Session</h2>

                        <div className="appointment-form-grid">

                            <div className="appointment-field">
                                <label>Select Client</label>

                                <select
                                    name="clientId"
                                    value={formData.clientId}
                                    onChange={handleChange}
                                    required
                                >
                                    <option value="">
                                        Choose a client
                                    </option>

                                    {clients.map((client) => (
                                        <option
                                            key={client._id}
                                            value={client._id}
                                        >
                                            {client.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="appointment-field">
                                <label>Session Title</label>

                                <input
                                    type="text"
                                    name="title"
                                    value={formData.title}
                                    onChange={handleChange}
                                    maxLength="150"
                                    required
                                />
                            </div>

                            <div className="appointment-field">
                                <label>Start Date & Time</label>

                                <input
                                    type="datetime-local"
                                    name="appointmentDate"
                                    value={formData.appointmentDate}
                                    onChange={handleChange}
                                    required
                                />
                            </div>

                            <div className="appointment-field">
                                <label>End Date & Time</label>

                                <input
                                    type="datetime-local"
                                    name="endDate"
                                    value={formData.endDate}
                                    onChange={handleChange}
                                    required
                                />
                            </div>

                            <div className="appointment-field">
                                <label>Session Type</label>

                                <select
                                    name="appointmentType"
                                    value={formData.appointmentType}
                                    onChange={handleChange}
                                >
                                    <option value="online">Online</option>
                                    <option value="in-person">In Person</option>
                                </select>
                            </div>

                            <div className="appointment-field full-width">
                                <label>Session Notes</label>

                                <textarea
                                    name="notes"
                                    value={formData.notes}
                                    onChange={handleChange}
                                    maxLength="1000"
                                    rows="3"
                                    placeholder="Add private appointment notes..."
                                />
                            </div>

                        </div>

                        <div className="appointment-form-actions">

                            <button
                                type="button"
                                className="appointment-cancel-button"
                                onClick={() => setShowForm(false)}
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                className="appointment-submit-button"
                                disabled={saving}
                            >
                                {saving
                                    ? "Scheduling..."
                                    : "Save Appointment"}
                            </button>

                        </div>
                    </form>
                )}

                <div className="appointments-section-heading">
                    <h2>All Sessions</h2>

                    <span>
                        {appointments.length} appointments
                    </span>
                </div>

                {loading ? (
                    <div className="appointments-empty">
                        Loading appointments...
                    </div>

                ) : appointments.length === 0 ? (
                    <div className="appointments-empty">
                        <CalendarDays size={42} />

                        <h3>No appointments yet</h3>

                        <p>
                            Schedule your first therapy session.
                        </p>
                    </div>

                ) : (
                    <div className="appointments-list">

                        {appointments.map((appointment) => (
                            <div
                                className="appointment-card"
                                key={appointment._id}
                            >

                                <div className="appointment-card-main">

                                    <div className="appointment-date-box">
                                        <CalendarDays size={22} />

                                        <strong>
                                            {formatDate(appointment.appointmentDate)}
                                        </strong>
                                    </div>

                                    <div className="appointment-details">

                                        <h3>{appointment.title}</h3>

                                        <p>
                                            <User size={15} />
                                            {appointment.client?.name || "Client"}
                                        </p>

                                        <p>
                                            <Clock size={15} />

                                            {formatTime(appointment.appointmentDate)}
                                            {" – "}
                                            {formatTime(appointment.endDate)}
                                        </p>

                                        <p>
                                            {appointment.appointmentType === "online" ? (
                                                <Video size={15} />
                                            ) : (
                                                <MapPin size={15} />
                                            )}

                                            {appointment.appointmentType}
                                        </p>

                                    </div>
                                </div>

                                <div className="appointment-card-footer">

                                    <span
                                        className={`appointment-status ${appointment.status}`}
                                    >
                                        {appointment.status}
                                    </span>

                                    {appointment.status === "scheduled" && (
                                        <div className="appointment-actions">

                                            <button
                                                onClick={() => handleStatusUpdate(
                                                    appointment._id,
                                                    "completed"
                                                )}
                                                title="Mark completed"
                                            >
                                                <CheckCircle size={17} />
                                                Complete
                                            </button>

                                            <button
                                                onClick={() => handleStatusUpdate(
                                                    appointment._id,
                                                    "cancelled"
                                                )}
                                                title="Cancel appointment"
                                            >
                                                <XCircle size={17} />
                                                Cancel
                                            </button>

                                        </div>
                                    )}

                                </div>
                            </div>
                        ))}

                    </div>
                )}

            </div>
        </div>
    );
}

export default Appointments;
