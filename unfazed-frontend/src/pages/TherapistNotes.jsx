import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
    ArrowLeft,
    Lock,
    Share2,
    Plus,
    Pencil,
    Trash2,
    CalendarDays,
    FileText
} from "lucide-react";

import { getMyClients } from "../services/clientService";
import { getAppointments } from "../services/appointmentService";
import {
    getClientNotes,
    createSessionNote,
    updateSessionNote,
    shareSessionNote,
    deleteSessionNote
} from "../services/sessionNoteService";
import { getSubscriptionFeatures } from "../services/subscriptionService";

const emptyForm = {
    title: "",
    noteType: "private",
    templateType: "general",
    appointmentId: "",
    subjective: "",
    objective: "",
    assessment: "",
    plan: "",
    content: ""
};

function TherapistNotes() {
    const { id } = useParams();
    const [client, setClient] = useState(null);
    const [appointments, setAppointments] = useState([]);
    const [notes, setNotes] = useState([]);
    const [form, setForm] = useState(emptyForm);
    const [editingId, setEditingId] = useState(null);
    const [editorOpen, setEditorOpen] = useState(false);
    const [loadedClientId, setLoadedClientId] = useState(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [templateAccess, setTemplateAccess] = useState({
        general: true,
        SOAP: false,
        DAP: false
    });

    const load = useCallback(async () => {
        try {
            const [clients, allAppointments, clientNotes, features] = await Promise.all([
                getMyClients(),
                getAppointments(),
                getClientNotes(id),
                getSubscriptionFeatures()
            ]);
            setError("");
            const selected = clients.find((item) => item._id === id);
            if (!selected) {
                setError("Client not found.");
                return;
            }
            setClient(selected);
            setAppointments(
                allAppointments.filter((item) => item.client?._id === id)
            );
            setNotes(clientNotes);
            setTemplateAccess(Object.fromEntries(
                features.features
                    .filter((feature) => feature.key.startsWith("notes.template."))
                    .map((feature) => [
                        feature.key.replace("notes.template.", ""),
                        feature.available
                    ])
            ));
        } catch (err) {
            setError(err.message);
        } finally {
            setLoadedClientId(id);
        }
    }, [id]);

    useEffect(() => {
        // This effect initializes state from asynchronous API results.
        // oxlint-disable-next-line react/set-state-in-effect
        load();
    }, [load]);

    const openCreate = () => {
        setEditingId(null);
        setForm(emptyForm);
        setMessage("");
        setError("");
        setEditorOpen(true);
    };

    const openEdit = (note) => {
        setEditingId(note._id);
        setForm({
            title: note.title || "",
            noteType: note.noteType,
            templateType: note.templateType || "general",
            appointmentId: note.appointment?._id || "",
            subjective: note.subjective || "",
            objective: note.objective || "",
            assessment: note.assessment || "",
            plan: note.plan || "",
            content: note.content || ""
        });
        setMessage("");
        setError("");
        setEditorOpen(true);
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        setMessage("");
        try {
            if (editingId) {
                await updateSessionNote(editingId, form);
                setMessage("Note updated successfully.");
            } else {
                await createSessionNote({ ...form, clientId: id });
                setMessage("Clinical note created successfully.");
            }
            setEditorOpen(false);
            await load();
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    const loading = loadedClientId !== id;

    const handleShare = async (note) => {
        if (!window.confirm(`Share "${note.title}" with ${client?.name}?`)) return;
        try {
            await shareSessionNote(note._id);
            setMessage("Note shared with the client.");
            await load();
        } catch (err) {
            setError(err.message);
        }
    };

    const handleDelete = async (note) => {
        if (!window.confirm(`Delete "${note.title}" permanently?`)) return;
        try {
            await deleteSessionNote(note._id);
            setMessage("Note deleted successfully.");
            await load();
        } catch (err) {
            setError(err.message);
        }
    };

    const formatDate = (value) => {
        if (!value) return "Unknown";
        return new Date(value).toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    };

    if (loading) return <div className="notes-page">Loading clinical notes...</div>;

    return (
        <div className="notes-page">
            <div className="notes-header">
                <div>
                    <Link to={`/clients/${id}`} className="notes-back-link">
                        <ArrowLeft size={17} /> Back to Client
                    </Link>
                    <p className="notes-eyebrow">CLINICAL DOCUMENTATION</p>
                    <h1>{client?.name || "Client"} Notes</h1>
                </div>
                <button className="notes-create-button" onClick={openCreate}>
                    <Plus size={18} /> Create Note
                </button>
            </div>

            {message && <p className="notes-success">{message}</p>}
            {error && <p className="notes-error">{error}</p>}

            {editorOpen && (
                <form className="note-editor" onSubmit={handleSubmit}>
                    <div className="note-editor-heading">
                        <h2>{editingId ? "Edit Clinical Note" : "New Clinical Note"}</h2>
                        {editingId && form.noteType === "shared" && (
                            <span className="note-type-badge shared">Shared</span>
                        )}
                    </div>

                    <label>Note title</label>
                    <input
                        value={form.title}
                        onChange={(event) => setForm({ ...form, title: event.target.value })}
                        maxLength={200}
                        required
                        placeholder="Session note title"
                    />

                    <div className="note-editor-grid">
                        <div>
                            <label>Visibility</label>
                            <select
                                value={form.noteType}
                                onChange={(event) => setForm({ ...form, noteType: event.target.value })}
                                disabled={Boolean(editingId)}
                            >
                                <option value="private">Private - therapist only</option>
                                <option value="shared">Shared - visible to client</option>
                            </select>
                        </div>
                        <div>
                            <label>Template</label>
                            <select
                                value={form.templateType}
                                onChange={(event) => setForm({ ...form, templateType: event.target.value })}
                            >
                                <option value="general">General</option>
                                <option value="SOAP" disabled={!templateAccess.SOAP}>SOAP</option>
                                <option value="DAP" disabled={!templateAccess.DAP}>DAP</option>
                            </select>
                        </div>
                        <div>
                            <label>Linked appointment</label>
                            <select
                                value={form.appointmentId}
                                onChange={(event) => setForm({ ...form, appointmentId: event.target.value })}
                            >
                                <option value="">No appointment</option>
                                {appointments.map((appointment) => (
                                    <option key={appointment._id} value={appointment._id}>
                                        {appointment.title} - {formatDate(appointment.appointmentDate)}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>
                    {(!templateAccess.SOAP || !templateAccess.DAP) && (
                        <p className="note-template-upgrade">
                            SOAP and DAP templates require a higher subscription tier.{" "}
                            <Link to="/subscription">View plans</Link>
                        </p>
                    )}

                    {form.templateType === "general" ? (
                        <>
                            <label>Note content</label>
                            <textarea
                                rows={10}
                                value={form.content}
                                onChange={(event) => setForm({ ...form, content: event.target.value })}
                                placeholder="Enter clinical observations..."
                            />
                        </>
                    ) : (
                        <div className="note-template-fields">
                            {form.templateType === "SOAP" ? (
                                <>
                                    <label>Subjective</label>
                                    <textarea rows={4} value={form.subjective} onChange={(event) => setForm({ ...form, subjective: event.target.value })} />
                                    <label>Objective</label>
                                    <textarea rows={4} value={form.objective} onChange={(event) => setForm({ ...form, objective: event.target.value })} />
                                    <label>Assessment</label>
                                    <textarea rows={4} value={form.assessment} onChange={(event) => setForm({ ...form, assessment: event.target.value })} />
                                    <label>Plan</label>
                                    <textarea rows={4} value={form.plan} onChange={(event) => setForm({ ...form, plan: event.target.value })} />
                                </>
                            ) : (
                                <>
                                    <label>Data</label>
                                    <textarea rows={4} value={form.subjective} onChange={(event) => setForm({ ...form, subjective: event.target.value })} />
                                    <label>Assessment</label>
                                    <textarea rows={4} value={form.assessment} onChange={(event) => setForm({ ...form, assessment: event.target.value })} />
                                    <label>Plan</label>
                                    <textarea rows={4} value={form.plan} onChange={(event) => setForm({ ...form, plan: event.target.value })} />
                                </>
                            )}
                        </div>
                    )}

                    <div className="note-editor-actions">
                        <button type="button" className="notes-secondary-button" onClick={() => setEditorOpen(false)}>
                            Cancel
                        </button>
                        <button type="submit" className="notes-create-button" disabled={saving}>
                            {saving ? "Saving..." : editingId ? "Save Changes" : "Create Note"}
                        </button>
                    </div>
                </form>
            )}

            <section className="notes-list">
                {notes.length === 0 ? (
                    <div className="notes-empty">
                        <FileText size={38} />
                        <h2>No clinical notes yet</h2>
                        <p>Create the first private or shared note for this client.</p>
                    </div>
                ) : notes.map((note) => (
                    <article className={`clinical-note-card ${note.noteType}`} key={note._id}>
                        <div className="clinical-note-top">
                            <div>
                                <span className={`note-type-badge ${note.noteType}`}>
                                    {note.noteType === "private" ? <Lock size={13} /> : <Share2 size={13} />}
                                    {note.noteType}
                                </span>
                                <span className="note-template-badge">{note.templateType}</span>
                            </div>
                            <div className="clinical-note-actions">
                                {note.noteType === "private" && (
                                    <button onClick={() => handleShare(note)} title="Share with client">
                                        <Share2 size={16} />
                                    </button>
                                )}
                                <button onClick={() => openEdit(note)} title="Edit note">
                                    <Pencil size={16} />
                                </button>
                                <button onClick={() => handleDelete(note)} title="Delete note">
                                    <Trash2 size={16} />
                                </button>
                            </div>
                        </div>
                        <h2>{note.title}</h2>
                        {note.appointment && (
                            <p className="note-linked-appointment">
                                <CalendarDays size={14} />
                                {note.appointment.title || "Linked appointment"}
                            </p>
                        )}
                        {note.templateType === "general" ? (
                            <p className="clinical-note-content">{note.content || "No content entered."}</p>
                        ) : (
                            <div className="clinical-note-content">
                                {note.subjective && <p><strong>{note.templateType === "SOAP" ? "Subjective" : "Data"}:</strong> {note.subjective}</p>}
                                {note.objective && <p><strong>Objective:</strong> {note.objective}</p>}
                                {note.assessment && <p><strong>Assessment:</strong> {note.assessment}</p>}
                                {note.plan && <p><strong>Plan:</strong> {note.plan}</p>}
                            </div>
                        )}
                        <div className="clinical-note-dates">
                            <span>Created {formatDate(note.createdAt)}</span>
                            <span>Updated {formatDate(note.updatedAt)}</span>
                        </div>
                    </article>
                ))}
            </section>
        </div>
    );
}

export default TherapistNotes;
