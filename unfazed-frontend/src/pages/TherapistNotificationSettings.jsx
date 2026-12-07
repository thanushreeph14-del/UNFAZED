import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowLeft,
    Bell,
    Check,
    Clock3,
    Mail,
    MessageCircle,
    RefreshCw,
    Save
} from "lucide-react";
import {
    getTherapistDeliveryHistory,
    getTherapistNotificationSettings,
    updateTherapistNotificationSettings
} from "../services/notificationService";

const DEFAULT_SETTINGS = {
    emailEnabled: false,
    whatsappEnabled: false,
    reminderHours: [24, 1],
    timeZone: "UTC"
};

function IntegrationStatus({ configured }) {
    return (
        <span className={`integration-status ${configured ? "is-ready" : "is-missing"}`}>
            <span />
            {configured ? "Configured" : "Not configured"}
        </span>
    );
}

function deliveryStatusLabel(status) {
    if (status === "sent") return "Accepted by provider";
    if (status === "pending") return "Pending";
    if (status === "processing") return "Processing";
    if (status === "retrying") return "Retry scheduled";
    if (status === "not_configured") return "Not configured";
    if (status === "skipped") return "Skipped";
    return "Failed";
}

function TherapistNotificationSettings() {
    const [settings, setSettings] = useState(DEFAULT_SETTINGS);
    const [integrations, setIntegrations] = useState({
        emailConfigured: false,
        whatsappConfigured: false
    });
    const [deliveries, setDeliveries] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [saved, setSaved] = useState(false);

    useEffect(() => {
        let active = true;
        Promise.all([
            getTherapistNotificationSettings(),
            getTherapistDeliveryHistory()
        ]).then(([settingsResponse, historyResponse]) => {
            if (!active) return;
            setSettings({
                ...DEFAULT_SETTINGS,
                ...settingsResponse.settings
            });
            setIntegrations(settingsResponse.integrations);
            setDeliveries(historyResponse.deliveries || []);
        }).catch((loadError) => {
            if (active) setError(loadError.message);
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => {
            active = false;
        };
    }, []);

    const toggleReminder = (hour) => {
        setSettings((current) => ({
            ...current,
            reminderHours: current.reminderHours.includes(hour)
                ? current.reminderHours.filter((value) => value !== hour)
                : [...current.reminderHours, hour].sort((a, b) => b - a)
        }));
        setSaved(false);
    };

    const saveSettings = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        setSaved(false);
        try {
            const response = await updateTherapistNotificationSettings(settings);
            setSettings({
                ...DEFAULT_SETTINGS,
                ...response.settings
            });
            setIntegrations(response.integrations);
            setSaved(true);
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <div className="dashboard-loading">Loading notification settings...</div>;
    }

    return (
        <div className="dashboard-layout">
            <aside className="sidebar">
                <div className="sidebar-logo">
                    <h2>UNFAZED<span>.</span></h2>
                    <p>THERAPIST SPACE</p>
                </div>
                <p className="sidebar-label">WORKSPACE</p>
                <nav className="sidebar-nav">
                    <Link to="/dashboard" className="nav-item">
                        <ArrowLeft size={18} />
                        Dashboard
                    </Link>
                    <Link to="/notifications" className="nav-item">
                        <Bell size={18} />
                        In-app notifications
                    </Link>
                    <Link to="/notification-settings" className="nav-item active">
                        <MessageCircle size={18} />
                        Notification Settings
                    </Link>
                </nav>
            </aside>

            <main className="dashboard-main notification-settings-page">
                <header className="dashboard-header">
                    <div>
                        <p>THERAPIST WORKSPACE</p>
                        <h2>Notification settings</h2>
                    </div>
                </header>

                <form onSubmit={saveSettings}>
                    <section className="reminder-settings-card">
                        <div className="reminder-section-heading">
                            <div>
                                <span className="reminder-eyebrow">APPOINTMENT UPDATES</span>
                                <h3>Email notifications</h3>
                                <p>Send confirmations, cancellations, reschedules and reminders to your clients.</p>
                            </div>
                            <IntegrationStatus configured={integrations.emailConfigured} />
                        </div>
                        <label className="reminder-toggle">
                            <span className="reminder-toggle-copy">
                                <Mail size={18} />
                                <span>Enable email notifications</span>
                            </span>
                            <input
                                type="checkbox"
                                checked={settings.emailEnabled}
                                onChange={(event) => {
                                    setSettings({ ...settings, emailEnabled: event.target.checked });
                                    setSaved(false);
                                }}
                            />
                        </label>
                    </section>

                    <section className="reminder-settings-card">
                        <div className="reminder-section-heading">
                            <div>
                                <span className="reminder-eyebrow">META WHATSAPP CLOUD API</span>
                                <h3>WhatsApp notifications</h3>
                                <p>Messages use approved WhatsApp Business templates only.</p>
                            </div>
                            <IntegrationStatus configured={integrations.whatsappConfigured} />
                        </div>
                        <label className="reminder-toggle">
                            <span className="reminder-toggle-copy">
                                <MessageCircle size={18} />
                                <span>Enable WhatsApp notifications</span>
                            </span>
                            <input
                                type="checkbox"
                                checked={settings.whatsappEnabled}
                                onChange={(event) => {
                                    setSettings({ ...settings, whatsappEnabled: event.target.checked });
                                    setSaved(false);
                                }}
                            />
                        </label>
                    </section>

                    <section className="reminder-settings-card">
                        <div className="reminder-section-heading">
                            <div>
                                <span className="reminder-eyebrow">SCHEDULE</span>
                                <h3>Reminder timing</h3>
                                <p>Reminders are queued from the appointment time in your selected time zone.</p>
                            </div>
                            <Clock3 size={21} />
                        </div>
                        <div className="reminder-timing-options">
                            {[24, 1].map((hour) => (
                                <label className="reminder-check-option" key={hour}>
                                    <input
                                        type="checkbox"
                                        checked={settings.reminderHours.includes(hour)}
                                        onChange={() => toggleReminder(hour)}
                                    />
                                    {hour === 24 ? "24 hours before" : "1 hour before"}
                                </label>
                            ))}
                        </div>
                        <label className="reminder-timezone">
                            Appointment time zone (IANA)
                            <input
                                type="text"
                                value={settings.timeZone}
                                placeholder="Asia/Kolkata"
                                maxLength={100}
                                onChange={(event) => {
                                    setSettings({ ...settings, timeZone: event.target.value });
                                    setSaved(false);
                                }}
                            />
                            <span>For example: Asia/Kolkata, Europe/London or America/New_York.</span>
                        </label>
                    </section>

                    {error && <p className="reminder-form-error" role="alert">{error}</p>}
                    {saved && (
                        <p className="reminder-form-success" role="status">
                            <Check size={16} /> Notification preferences saved.
                        </p>
                    )}
                    <button className="reminder-save-button" type="submit" disabled={saving}>
                        <Save size={17} />
                        {saving ? "Saving..." : "Save preferences"}
                    </button>
                </form>

                <section className="reminder-settings-card delivery-history-card">
                    <div className="reminder-section-heading">
                        <div>
                            <span className="reminder-eyebrow">RECENT ACTIVITY</span>
                            <h3>Delivery history</h3>
                            <p>Provider acceptance does not confirm that a recipient read a message.</p>
                        </div>
                        <RefreshCw size={20} />
                    </div>
                    {deliveries.length === 0 ? (
                        <div className="reminder-history-empty">
                            No email or WhatsApp deliveries have been recorded.
                        </div>
                    ) : (
                        <div className="reminder-history-list">
                            {deliveries.map((delivery) => (
                                <article className="reminder-history-row" key={delivery._id}>
                                    <div className="reminder-history-main">
                                        <strong>{delivery.title}</strong>
                                        <span>{delivery.channel === "email" ? "Email" : "WhatsApp"}</span>
                                    </div>
                                    <div className="reminder-history-meta">
                                        <span className={`delivery-result delivery-${delivery.deliveryStatus}`}>
                                            {deliveryStatusLabel(delivery.deliveryStatus)}
                                        </span>
                                        <time dateTime={delivery.createdAt}>
                                            {new Date(delivery.createdAt).toLocaleString()}
                                        </time>
                                        {delivery.attemptCount > 0 && (
                                            <small>Attempts: {delivery.attemptCount}</small>
                                        )}
                                        {delivery.nextRetryAt && (
                                            <small>
                                                Next retry: {new Date(delivery.nextRetryAt).toLocaleString()}
                                            </small>
                                        )}
                                        {delivery.providerMessageId && (
                                            <small>Provider ID: {delivery.providerMessageId}</small>
                                        )}
                                        {delivery.deliveryError && (
                                            <small className="delivery-error">{delivery.deliveryError}</small>
                                        )}
                                    </div>
                                </article>
                            ))}
                        </div>
                    )}
                </section>
                <p className="reminder-disclaimer">
                    Email or WhatsApp messages are never reported as sent unless the provider accepted the request.
                    WhatsApp also requires a valid E.164 client phone number and approved templates.
                </p>
            </main>
        </div>
    );
}

export default TherapistNotificationSettings;
