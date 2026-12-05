
const API_BASE_URL = "http://localhost:5000/api";

const apiRequest = async (endpoint, options = {}) => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(
        `${API_BASE_URL}${endpoint}`,
        {
            ...options,
            headers: {
                "Content-Type": "application/json",
                ...(token && {
                    Authorization: `Bearer ${token}`
                }),
                ...options.headers
            }
        }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Something went wrong"
        );
    }

    return data;
};

export const getMyInvoices = async () => {
    return await apiRequest("/invoices");
};

export const getInvoiceById = async (invoiceId) => {
    return await apiRequest(`/invoices/${invoiceId}`);
};

// Download invoice PDF
export const downloadInvoicePdf = async (invoiceId) => {
    const token = localStorage.getItem("unfazedToken");

    const response = await fetch(
        `${API_BASE_URL}/invoices/${invoiceId}/download`,
        {
            method: "GET",
            headers: {
                ...(token && {
                    Authorization: `Bearer ${token}`
                })
            }
        }
    );

    if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        throw new Error(
            data.message || "Unable to download invoice PDF"
        );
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

export default apiRequest;
