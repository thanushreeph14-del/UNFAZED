
const mongoose = require("mongoose");
const PDFDocument = require("pdfkit");

const razorpay = require("../config/razorpay");

const Invoice = require("../models/Invoice");
const ClientPackagePurchase = require("../models/ClientPackagePurchase");
const Therapist = require("../models/Therapist");
const Client = require("../models/Client");

// ==========================================
// GET ALL INVOICES
// ==========================================

const getMyInvoices = async (req, res) => {
    try {
        const invoices = await Invoice.find({
            therapist: req.therapistId
        })
            .sort({ paymentDate: -1 })
            .lean();

        return res.status(200).json({
            success: true,
            message: "Invoices fetched successfully",
            count: invoices.length,
            invoices
        });

    } catch (error) {
        console.error("Get invoices error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch invoices"
        });
    }
};

// ==========================================
// GET SINGLE INVOICE
// ==========================================

const getInvoiceById = async (req, res) => {
    try {
        const { invoiceId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(invoiceId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid invoice ID"
            });
        }

        const invoice = await Invoice.findOne({
            _id: invoiceId,
            therapist: req.therapistId
        }).lean();

        if (!invoice) {
            return res.status(404).json({
                success: false,
                message: "Invoice not found"
            });
        }

        return res.status(200).json({
            success: true,
            message: "Invoice fetched successfully",
            invoice
        });

    } catch (error) {
        console.error("Get invoice error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch invoice"
        });
    }
};

// ==========================================
// RECOVER MISSING INVOICE
// ==========================================

const recoverMissingInvoice = async (req, res) => {
    try {
        const { purchaseId } = req.params;
        const therapistId = req.therapistId;

        if (!mongoose.Types.ObjectId.isValid(purchaseId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid purchase ID"
            });
        }

        const purchase = await ClientPackagePurchase.findOne({
            _id: purchaseId,
            therapist: therapistId,
            status: { $in: ["paid", "refunded"] }
        });

        if (!purchase) {
            return res.status(404).json({
                success: false,
                message: "Captured purchase not found for this therapist"
            });
        }

        const existingInvoice = await Invoice.findOne({
            purchase: purchase._id,
            therapist: therapistId
        });

        if (existingInvoice) {
            return res.status(200).json({
                success: true,
                message: "Invoice already exists",
                invoice: existingInvoice
            });
        }

        if (
            purchase.paymentProvider !== "razorpay" ||
            !purchase.paymentId ||
            !purchase.paymentOrderId
        ) {
            return res.status(400).json({
                success: false,
                message: "Required Razorpay payment details are missing"
            });
        }

        if (!process.env.RAZORPAY_KEY_SECRET) {
            return res.status(500).json({
                success: false,
                message: "Razorpay is not configured"
            });
        }

        const payment = await razorpay.payments.fetch(
            purchase.paymentId
        );

        const expectedAmount = Math.round(
            Number(purchase.packageSnapshot.price) * 100
        );

        if (
            !Number.isSafeInteger(expectedAmount) ||
            expectedAmount <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid purchase amount"
            });
        }

        if (payment.id !== purchase.paymentId) {
            return res.status(400).json({
                success: false,
                message: "Razorpay payment ID does not match"
            });
        }

        if (payment.order_id !== purchase.paymentOrderId) {
            return res.status(400).json({
                success: false,
                message: "Razorpay order ID does not match"
            });
        }

        if (payment.amount !== expectedAmount) {
            return res.status(400).json({
                success: false,
                message: "Razorpay payment amount does not match"
            });
        }

        if (
            payment.currency !== "INR" ||
            purchase.currency !== "INR"
        ) {
            return res.status(400).json({
                success: false,
                message: "Payment currency verification failed"
            });
        }

        const providerRefundedAmount = Number(payment.amount_refunded || 0);
        const recordedRefundedAmount = Number(purchase.amountRefunded || 0);
        if (
            !["captured", "refunded"].includes(payment.status) ||
            payment.captured === false
        ) {
            return res.status(400).json({
                success: false,
                message: "Payment is not captured"
            });
        }
        if (
            !Number.isSafeInteger(providerRefundedAmount) ||
            providerRefundedAmount !== recordedRefundedAmount
        ) {
            return res.status(409).json({
                success: false,
                message: "Refund status is still being reconciled"
            });
        }

        const therapist = await Therapist.findById(
            purchase.therapist
        );

        const client = await Client.findById(
            purchase.client
        );

        if (!therapist || !client) {
            return res.status(404).json({
                success: false,
                message: "Therapist or client details are unavailable"
            });
        }

        const paymentDate = purchase.paymentVerifiedAt
            ? new Date(purchase.paymentVerifiedAt)
            : new Date(payment.created_at * 1000);

        const subtotal = Number(
            purchase.packageSnapshot.price
        );

        const taxAmount = 0;
        const totalAmount = subtotal + taxAmount;
        const refundedAmount = recordedRefundedAmount / 100;
        const paymentStatus = purchase.status === "refunded" ||
            recordedRefundedAmount >= expectedAmount
            ? "refunded"
            : recordedRefundedAmount > 0
                ? "partially_refunded"
                : "paid";

        const invoiceNumber =
            `UNF-${paymentDate.getFullYear()}-${purchase._id.toString().toUpperCase()}`;

        const invoice = await Invoice.findOneAndUpdate(
            {
                purchase: purchase._id
            },
            {
                $set: {
                    paymentStatus,
                    refundStatus: purchase.refundStatus || "none",
                    refundedAmount,
                    netPaidAmount: totalAmount - refundedAmount,
                    lastRefundAt: purchase.lastRefundAt || null
                },
                $setOnInsert: {
                    invoiceNumber,
                    purchase: purchase._id,
                    therapist: purchase.therapist,
                    client: purchase.client,

                    therapistSnapshot: {
                        name: therapist.name,
                        email: therapist.email
                    },

                    clientSnapshot: {
                        name: client.name,
                        email: client.email,
                        phone: client.phone || ""
                    },

                    packageSnapshot: {
                        name: purchase.packageSnapshot.name,
                        sessions: purchase.packageSnapshot.sessions,
                        price: subtotal
                    },

                    currency: "INR",
                    subtotal,
                    taxAmount,
                    totalAmount,
                    paymentId: purchase.paymentId,
                    paymentOrderId: purchase.paymentOrderId,
                    paymentDate
                }
            },
            {
                returnDocument: "after",
                upsert: true,
                setDefaultsOnInsert: true
            }
        );

        return res.status(201).json({
            success: true,
            message: "Missing invoice recovered successfully",
            invoice
        });

    } catch (error) {
        console.error("Recover Invoice Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        return res.status(500).json({
            success: false,
            message: "Unable to recover invoice. Please check the server logs."
        });
    }
};

// ==========================================
// DOWNLOAD ONE-PAGE PDF RECEIPT
// ==========================================

const downloadInvoicePdf = async (req, res) => {
    try {
        const { invoiceId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(invoiceId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid invoice ID"
            });
        }

        const invoice = await Invoice.findOne({
            _id: invoiceId,
            therapist: req.therapistId
        }).lean();

        if (!invoice) {
            return res.status(404).json({
                success: false,
                message: "Invoice not found"
            });
        }

        if (!["paid", "partially_refunded", "refunded"].includes(
            invoice.paymentStatus
        ) || invoice.currency !== "INR") {
            return res.status(400).json({
                success: false,
                message: "This invoice is not eligible for download"
            });
        }

        const formatAmount = (amount) => {
            return `INR ${Number(amount || 0).toLocaleString("en-IN", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            })}`;
        };

        const formatDate = (date) => {
            if (!date) return "Not available";

            return new Date(date).toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "long",
                year: "numeric"
            });
        };

        const filename = `${String(invoice.invoiceNumber)
            .replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`;

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${filename}"`
        );
        res.setHeader("Cache-Control", "private, no-store");

        // ======================================
        // A4 PDF - PREVENT EXTRA PAGE
        // ======================================

        const doc = new PDFDocument({
            size: "A4",
            margins: {
                top: 0,
                bottom: 0,
                left: 45,
                right: 45
            },
            autoFirstPage: true
        });

        doc.on("error", (error) => {
            console.error("Invoice PDF Error:", error);

            if (!res.headersSent) {
                res.status(500).end();
            } else {
                res.destroy(error);
            }
        });

        doc.pipe(res);

        const left = 45;
        const right = 550;
        const width = right - left;

        // ======================================
        // BRAND HEADER
        // ======================================

        doc.rect(0, 0, 595.28, 185).fill("#183b2a");

        doc
            .fillColor("#d6ad63")
            .font("Helvetica-Bold")
            .fontSize(30)
            .text("UNFAZED", left, 43);

        doc
            .fillColor("#ffffff")
            .font("Helvetica")
            .fontSize(9)
            .text("THERAPY AND WELLNESS", left + 2, 82);

        doc
            .fillColor("#ffffff")
            .font("Helvetica-Bold")
            .fontSize(22)
            .text("PAYMENT RECEIPT", left, 119);

        doc
            .fillColor("#e2e8e3")
            .font("Helvetica")
            .fontSize(9)
            .text(
                "Your payment confirmation and package details",
                left,
                151
            );

        doc.rect(0, 185, 595.28, 4).fill("#d6ad63");

        // ======================================
        // RECEIPT NUMBER AND DATE
        // ======================================

        doc
            .fillColor("#8b8b8b")
            .font("Helvetica-Bold")
            .fontSize(8)
            .text("RECEIPT NUMBER", left, 220);

        doc
            .fillColor("#183b2a")
            .font("Helvetica-Bold")
            .fontSize(11)
            .text(invoice.invoiceNumber, left, 238);

        doc
            .fillColor("#8b8b8b")
            .font("Helvetica-Bold")
            .fontSize(8)
            .text("PAYMENT DATE", 350, 220);

        doc
            .fillColor("#183b2a")
            .font("Helvetica-Bold")
            .fontSize(11)
            .text(formatDate(invoice.paymentDate), 350, 238);

        // ======================================
        // THERAPIST AND CLIENT DETAILS
        // ======================================

        const detailsY = 292;

        doc
            .roundedRect(left, detailsY, 240, 105, 8)
            .fill("#f3f6f2");

        doc
            .fillColor("#b38a43")
            .font("Helvetica-Bold")
            .fontSize(9)
            .text("THERAPIST DETAILS", left + 15, detailsY + 17);

        doc
            .fillColor("#183b2a")
            .font("Helvetica-Bold")
            .fontSize(11)
            .text(
                invoice.therapistSnapshot?.name || "Therapist",
                left + 15,
                detailsY + 42,
                { width: 210, lineBreak: false }
            );

        doc
            .fillColor("#666666")
            .font("Helvetica")
            .fontSize(9)
            .text(
                invoice.therapistSnapshot?.email || "",
                left + 15,
                detailsY + 65,
                { width: 210, lineBreak: false }
            );

        doc
            .roundedRect(310, detailsY, 240, 105, 8)
            .fill("#f3f6f2");

        doc
            .fillColor("#b38a43")
            .font("Helvetica-Bold")
            .fontSize(9)
            .text("CLIENT DETAILS", 325, detailsY + 17);

        doc
            .fillColor("#183b2a")
            .font("Helvetica-Bold")
            .fontSize(11)
            .text(
                invoice.clientSnapshot?.name || "Client",
                325,
                detailsY + 42,
                { width: 210, lineBreak: false }
            );

        doc
            .fillColor("#666666")
            .font("Helvetica")
            .fontSize(9)
            .text(
                invoice.clientSnapshot?.email || "",
                325,
                detailsY + 65,
                { width: 210, lineBreak: false }
            );

        // ======================================
        // PURCHASE DETAILS
        // ======================================

        doc
            .fillColor("#183b2a")
            .font("Helvetica-Bold")
            .fontSize(14)
            .text("Purchase Details", left, 435);

        const tableY = 467;

        doc
            .roundedRect(left, tableY, width, 36, 5)
            .fill("#183b2a");

        doc
            .fillColor("#ffffff")
            .font("Helvetica-Bold")
            .fontSize(9)
            .text("PACKAGE", left + 15, tableY + 13);

        doc.text("SESSIONS", 365, tableY + 13);
        doc.text("AMOUNT", 455, tableY + 13);

        doc
            .fillColor("#263b2e")
            .font("Helvetica-Bold")
            .fontSize(10)
            .text(
                invoice.packageSnapshot?.name || "Package",
                left + 15,
                tableY + 58,
                { width: 250, lineBreak: false }
            );

        doc
            .font("Helvetica")
            .text(
                String(invoice.packageSnapshot?.sessions || 0),
                365,
                tableY + 58
            );

        doc
            .font("Helvetica-Bold")
            .text(
                formatAmount(invoice.subtotal),
                455,
                tableY + 58
            );

        doc
            .strokeColor("#e1e5e1")
            .lineWidth(1)
            .moveTo(left, tableY + 88)
            .lineTo(right, tableY + 88)
            .stroke();

        // ======================================
        // PAYMENT SUMMARY
        // ======================================

        const summaryY = 570;

        doc
            .fillColor("#777777")
            .font("Helvetica")
            .fontSize(10)
            .text("Subtotal", 340, summaryY);

        doc
            .fillColor("#263b2e")
            .text(
                formatAmount(invoice.subtotal),
                450,
                summaryY,
                { width: 100, align: "right", lineBreak: false }
            );

        doc
            .fillColor("#777777")
            .text("Tax", 340, summaryY + 27);

        doc
            .fillColor("#263b2e")
            .text(
                formatAmount(invoice.taxAmount),
                450,
                summaryY + 27,
                { width: 100, align: "right", lineBreak: false }
            );

        doc
            .fillColor("#777777")
            .text("Refunded", 340, summaryY + 54);

        doc
            .fillColor("#263b2e")
            .text(
                formatAmount(invoice.refundedAmount),
                450,
                summaryY + 54,
                { width: 100, align: "right", lineBreak: false }
            );

        doc
            .roundedRect(310, summaryY + 82, 240, 48, 7)
            .fill("#183b2a");

        doc
            .fillColor("#e8c987")
            .font("Helvetica-Bold")
            .fontSize(9)
            .text("NET PAID", 325, summaryY + 100);

        doc
            .fillColor("#ffffff")
            .font("Helvetica-Bold")
            .fontSize(13)
            .text(
                formatAmount(
                    invoice.netPaidAmount ??
                    Number(invoice.totalAmount) - Number(invoice.refundedAmount || 0)
                ),
                410,
                summaryY + 97,
                { width: 125, align: "right", lineBreak: false }
            );

        // ======================================
        // PAYMENT STATUS
        // ======================================

        const paymentStatusLabel = invoice.paymentStatus === "refunded"
            ? "REFUNDED"
            : invoice.paymentStatus === "partially_refunded"
                ? "PARTIALLY REFUNDED"
                : "PAYMENT SUCCESSFUL";
        const paymentStatusColor = invoice.paymentStatus === "paid"
            ? "#e7f3e9"
            : "#fff1df";
        const paymentStatusTextColor = invoice.paymentStatus === "paid"
            ? "#216b36"
            : "#8a4c13";

        doc
            .roundedRect(left, 708, 190, 27, 6)
            .fill(paymentStatusColor);

        doc
            .fillColor(paymentStatusTextColor)
            .font("Helvetica-Bold")
            .fontSize(8)
            .text(paymentStatusLabel, left + 12, 717);

        // ======================================
        // RAZORPAY REFERENCES
        // ======================================

        doc
            .fillColor("#888888")
            .font("Helvetica-Bold")
            .fontSize(8)
            .text("RAZORPAY PAYMENT ID", left, 745);

        doc
            .fillColor("#333333")
            .font("Helvetica")
            .fontSize(8)
            .text(
                invoice.paymentId || "Not available",
                left,
                758,
                { lineBreak: false }
            );

        doc
            .fillColor("#888888")
            .font("Helvetica-Bold")
            .fontSize(8)
            .text("RAZORPAY ORDER ID", 310, 745);

        doc
            .fillColor("#333333")
            .font("Helvetica")
            .fontSize(8)
            .text(
                invoice.paymentOrderId || "Not available",
                310,
                758,
                { lineBreak: false }
            );

        // ======================================
        // FOOTER
        // ======================================

        doc
            .strokeColor("#d6ad63")
            .lineWidth(1.5)
            .moveTo(left, 785)
            .lineTo(right, 785)
            .stroke();

        doc
            .fillColor("#183b2a")
            .font("Helvetica-Bold")
            .fontSize(9)
            .text(
                "UNFAZED | THERAPY AND WELLNESS",
                left,
                800,
                {
                    width,
                    align: "center",
                    lineBreak: false
                }
            );

        doc
            .fillColor("#777777")
            .font("Helvetica")
            .fontSize(7)
            .text(
                "Payment receipt only. This is not a GST tax invoice.",
                left,
                816,
                {
                    width,
                    align: "center",
                    lineBreak: false
                }
            );

        // FINISH PDF
        doc.end();

    } catch (error) {
        console.error("Download Invoice PDF Error:", error);

        if (!res.headersSent) {
            return res.status(500).json({
                success: false,
                message: "Unable to generate invoice PDF"
            });
        }
    }
};

// ==========================================
// EXPORT CONTROLLERS
// ==========================================

module.exports = {
    getMyInvoices,
    getInvoiceById,
    recoverMissingInvoice,
    downloadInvoicePdf
};
