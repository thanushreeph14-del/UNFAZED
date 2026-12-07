import { API_BASE_URL } from "../config/api";
import { authenticatedFetch } from "./authSession";

export { API_BASE_URL };
export const API_URL = API_BASE_URL;
export default API_URL;

export const apiRequest = async (endpoint, options = {}) => {
    const response = await authenticatedFetch(
        "therapist",
        `${API_BASE_URL}${endpoint}`,
        {
            ...options,
            headers: {
                "Content-Type": "application/json",
                ...options.headers
            }
        }
    );
    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong");
    }

    return data;
};

export const getMyInvoices = async () => apiRequest("/invoices");

export const getInvoiceById = async (invoiceId) =>
    apiRequest(`/invoices/${invoiceId}`);

export const downloadInvoicePdf = async (invoiceId) => {
    const response = await authenticatedFetch(
        "therapist",
        `${API_BASE_URL}/invoices/${invoiceId}/download`,
        { method: "GET" }
    );

    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || "Unable to download invoice PDF");
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `UNFAZED-Invoice-${invoiceId}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
};
