
import { useEffect, useState } from "react";

import {
    getMyEnquiries,
    updateEnquiryStatus
} from "../services/enquiryService";

function Enquiries() {
    const [enquiries, setEnquiries] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [updatingId, setUpdatingId] = useState(null);

    useEffect(() => {
        const fetchEnquiries = async () => {
            try {
                const data = await getMyEnquiries();
                setEnquiries(data);
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        };

        fetchEnquiries();
    }, []);

    const handleStatusChange = async (id, status) => {
        try {
            setUpdatingId(id);
            setError("");

            const updatedEnquiry = await updateEnquiryStatus(id, status);

            setEnquiries((previousEnquiries) =>
                previousEnquiries.map((enquiry) =>
                    enquiry._id === id
                        ? updatedEnquiry
                        : enquiry
                )
            );

        } catch (err) {
            setError(err.message);
        } finally {
            setUpdatingId(null);
        }
    };

    if (loading) {
        return (
            <div className="enquiries-page">
                Loading enquiries...
            </div>
        );
    }

    if (error && enquiries.length === 0) {
        return (
            <div className="enquiries-page">
                Error: {error}
            </div>
        );
    }

    return (
        <div className="enquiries-page">

            <div className="enquiries-header">
                <div>
                    <h1>Client Enquiries</h1>
                    <p>
                        Manage messages from your potential clients.
                    </p>
                </div>

                <div className="enquiry-count">
                    {enquiries.length} Total Enquiries
                </div>
            </div>

            {error && (
                <p role="alert" className="enquiry-error">
                    {error}
                </p>
            )}

            {enquiries.length === 0 ? (

                <div className="empty-enquiries">
                    <h2>No enquiries yet</h2>
                    <p>
                        New client enquiries will appear here when
                        someone contacts you through your public profile.
                    </p>
                </div>

            ) : (

                <div className="enquiries-list">

                    {enquiries.map((enquiry) => (

                        <div
                            className="enquiry-card"
                            key={enquiry._id}
                        >

                            <div className="enquiry-card-header">

                                <h3>{enquiry.clientName}</h3>

                                <span className={`enquiry-status ${enquiry.status}`}>
                                    {enquiry.status}
                                </span>

                            </div>

                            <p className="enquiry-email">
                                <a href={`mailto:${enquiry.clientEmail}?subject=${encodeURIComponent(`Re: ${enquiry.subject || "Your enquiry"}`)}`}>
                                    {enquiry.clientEmail}
                                </a>
                            </p>

                            <h4 className="enquiry-subject">
                                {enquiry.subject || "General enquiry"}
                            </h4>

                            {enquiry.clientPhone && (
                                <p className="enquiry-phone">
                                    Phone: <a href={`tel:${enquiry.clientPhone.replace(/[^\d+]/g, "")}`}>
                                        {enquiry.clientPhone}
                                    </a>
                                </p>
                            )}

                            <p className="enquiry-message">
                                {enquiry.message}
                            </p>

                            <small>
                                Received:{" "}
                                {new Date(
                                    enquiry.createdAt
                                ).toLocaleString()}
                            </small>

                            <div className="enquiry-status-control">

                                <label htmlFor={`status-${enquiry._id}`}>
                                    Update Status
                                </label>

                                <select
                                    id={`status-${enquiry._id}`}
                                    value={enquiry.status}
                                    disabled={updatingId === enquiry._id}
                                    onChange={(e) =>
                                        handleStatusChange(
                                            enquiry._id,
                                            e.target.value
                                        )
                                    }
                                >
                                    <option value="new">
                                        New
                                    </option>

                                    <option value="contacted">
                                        Contacted
                                    </option>

                                    <option value="closed">
                                        Closed
                                    </option>

                                </select>

                                {updatingId === enquiry._id && (
                                    <small>Updating status...</small>
                                )}

                            </div>

                        </div>

                    ))}

                </div>

            )}

        </div>
    );
}

export default Enquiries;
