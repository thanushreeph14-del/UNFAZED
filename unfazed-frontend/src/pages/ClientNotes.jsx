import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Share2, FileText } from "lucide-react";
import { getSharedNotes } from "../services/sessionNoteService";

function ClientNotes() {
    const [notes, setNotes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        getSharedNotes()
            .then(setNotes)
            .catch((err) => setError(err.message))
            .finally(() => setLoading(false));
    }, []);

    const formatDate = (value) =>
        new Date(value).toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric"
        });

    return (
        <div className="client-notes-page">
            <header className="client-notes-header">
                <Link to="/client-dashboard" className="client-notes-back">
                    <ArrowLeft size={17} /> Dashboard
                </Link>
                <div>
                    <p className="client-dashboard-eyebrow">SHARED WITH YOU</p>
                    <h1>Clinical Notes</h1>
                </div>
            </header>

            {loading ? (
                <p>Loading shared notes...</p>
            ) : error ? (
                <p className="client-error">{error}</p>
            ) : notes.length === 0 ? (
                <div className="client-notes-empty">
                    <FileText size={38} />
                    <h2>No shared notes</h2>
                    <p>Your therapist has not shared any clinical notes yet.</p>
                </div>
            ) : (
                <section className="client-notes-list">
                    {notes.map((note) => (
                        <article className="client-note-card" key={`${note.title}-${note.updatedAt || note.createdAt}`}>
                            <div className="client-note-heading">
                                <span><Share2 size={14} /> Shared</span>
                                <span>{note.templateType}</span>
                            </div>
                            <h2>{note.title}</h2>
                            {note.templateType === "general" ? (
                                <p>{note.content || "No content entered."}</p>
                            ) : (
                                <>
                                    {note.subjective && <p><strong>{note.templateType === "SOAP" ? "Subjective" : "Data"}:</strong> {note.subjective}</p>}
                                    {note.objective && <p><strong>Objective:</strong> {note.objective}</p>}
                                    {note.assessment && <p><strong>Assessment:</strong> {note.assessment}</p>}
                                    {note.plan && <p><strong>Plan:</strong> {note.plan}</p>}
                                </>
                            )}
                            <div className="client-note-dates">
                                <span>Shared {formatDate(note.updatedAt || note.createdAt)}</span>
                            </div>
                        </article>
                    ))}
                </section>
            )}
        </div>
    );
}

export default ClientNotes;
