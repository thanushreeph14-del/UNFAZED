
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
    CalendarDays,
    Clock,
    ArrowLeft,
    ClipboardList
} from "lucide-react";

import { getClientAppointments } from "../services/clientAppointmentService";

function ClientAppointments() {
    const [appointments, setAppointments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const loadAppointments = async () => {
            try {
                const data = await getClientAppointments();
                setAppointments(data);
            } catch (err) {
                setError(
                    err.message || "Unable to load appointments."
                );
            } finally {
                setLoading(false);
            }
        };

        loadAppointments();
    }, []);

    const formatDate = (date) => {
        return new Date(date).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "long",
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
        <div className="client-dashboard-page">

            <header className="client-dashboard-header">

                <div className="client-dashboard-logo">
                    UNFAZED
                </div>

                <Link
                    to="/client-dashboard"
                    className="client-back-link"
                >
                    <ArrowLeft size={18} />
                    Dashboard
                </Link>

            </header>

            <main className="client-dashboard-content">

                <span className="client-dashboard-eyebrow">
                    YOUR THERAPY JOURNEY
                </span>

                <h1 className="client-appointments-title">
                    My Appointments
                </h1>

                <p className="client-appointments-description">
                    View your scheduled therapy sessions and
                    appointment details.
                </p>

                {loading ? (
                    <p>Loading your appointments...</p>
                ) : error ? (
                    <p className="client-error">{error}</p>
                ) : appointments.length === 0 ? (
                    <div className="client-appointments-empty">

                        <CalendarDays size={45} />

                        <h2>No Appointments Yet</h2>

                        <p>
                            You don't have any scheduled appointments
                            at the moment.
                        </p>

                    </div>
                ) : (
                    <div className="client-appointments-list">

                        {appointments.map((appointment) => (
                            <div
                                className="client-appointment-card"
                                key={appointment._id}
                            >

                                <div className="client-appointment-card-top">

                                    <div className="client-dashboard-card-icon">
                                        <CalendarDays size={23} />
                                    </div>

                                    <span className={`client-appointment-status ${appointment.status}`}>
                                        {appointment.status}
                                    </span>

                                </div>

                                <h2>
                                    {appointment.title || "Therapy Session"}
                                </h2>

                                <div className="client-appointment-detail">
                                    <CalendarDays size={18} />

                                    <span>
                                        {formatDate(appointment.appointmentDate)}
                                    </span>
                                </div>

                                <div className="client-appointment-detail">
                                    <Clock size={18} />

                                    <span>
                                        {formatTime(appointment.appointmentDate)}
                                        {appointment.endDate
                                            ? ` - ${formatTime(appointment.endDate)}`
                                            : ""}
                                    </span>
                                </div>

                                <div className="client-appointment-detail">
                                    <ClipboardList size={18} />

                                    <span>
                                        {appointment.appointmentType || "Session"}
                                    </span>
                                </div>

                            </div>
                        ))}

                    </div>
                )}

            </main>

        </div>
    );
}

export default ClientAppointments;
