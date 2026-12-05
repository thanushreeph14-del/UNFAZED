const express = require("express");
const router = express.Router();

const {
    getMyInvoices,
    getInvoiceById,
    recoverMissingInvoice,
    downloadInvoicePdf
} = require("../controllers/invoiceController");

const authMiddleware = require("../middleware/authMiddleware");

// Get all invoices
router.get(
    "/",
    authMiddleware,
    getMyInvoices
);

// Recover missing invoice
router.post(
    "/recover/:purchaseId",
    authMiddleware,
    recoverMissingInvoice
);

// Download invoice PDF
router.get(
    "/:invoiceId/download",
    authMiddleware,
    downloadInvoicePdf
);

// Get one invoice
router.get(
    "/:invoiceId",
    authMiddleware,
    getInvoiceById
);

module.exports = router;