
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
    ArrowLeft,
    Package,
    IndianRupee,
    CalendarDays,
    Layers,
    CheckCircle2,
    AlertCircle,
    CreditCard,
    Loader2
} from "lucide-react";

import API_URL from "../services/api";

import {
    createPackagePurchase
} from "../services/clientPackagePurchaseService";

// LOAD RAZORPAY CHECKOUT SCRIPT
const loadRazorpayScript = () => {
    return new Promise((resolve) => {
        if (window.Razorpay) {
            resolve(true);
            return;
        }

        const script = document.createElement("script");

        script.src = "https://checkout.razorpay.com/v1/checkout.js";

        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);

        document.body.appendChild(script);
    });
};

function ClientPackages() {
    const [packages, setPackages] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [purchasingPackageId, setPurchasingPackageId] = useState(null);

    const razorpayKeyId = import.meta.env.VITE_RAZORPAY_KEY_ID;

    // FETCH AVAILABLE PACKAGES
    useEffect(() => {
        const fetchPackages = async () => {
            try {
                const token = localStorage.getItem("unfazedClientToken");

                if (!token) {
                    throw new Error("Please log in to view packages");
                }

                const response = await fetch(
                    `${API_URL}/client-portal/packages`,
                    {
                        method: "GET",
                        headers: {
                            Authorization: `Bearer ${token}`
                        }
                    }
                );

                const data = await response.json();

                if (!response.ok) {
                    throw new Error(
                        data.message || "Unable to fetch packages"
                    );
                }

                setPackages(data.packages || []);

            } catch (err) {
                setError(err.message || "Unable to load packages");
            } finally {
                setLoading(false);
            }
        };

        fetchPackages();
    }, []);

    // HANDLE PACKAGE PURCHASE
    const handlePurchase = async (selectedPackage) => {
        try {
            setError("");
            setSuccess("");

            const token = localStorage.getItem("unfazedClientToken");

            if (!token) {
                throw new Error("Please log in before purchasing a package");
            }

            if (!razorpayKeyId) {
                throw new Error(
                    "Razorpay Key ID is missing. Please check your frontend .env file."
                );
            }

            setPurchasingPackageId(selectedPackage._id);

            // STEP 1: LOAD RAZORPAY CHECKOUT
            const scriptLoaded = await loadRazorpayScript();

            if (!scriptLoaded) {
                throw new Error(
                    "Unable to load Razorpay Checkout. Please check your internet connection."
                );
            }

            // STEP 2: CREATE PENDING PACKAGE PURCHASE
            const purchase = await createPackagePurchase(
                selectedPackage._id
            );

            const purchaseId = purchase?._id;

            if (!purchaseId) {
                throw new Error(
                    "Purchase ID was not returned by the server"
                );
            }

            // STEP 3: CREATE RAZORPAY ORDER
            const orderResponse = await fetch(
                `${API_URL}/razorpay/create-order`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        purchaseId
                    })
                }
            );

            const orderData = await orderResponse.json();

            if (!orderResponse.ok) {
                throw new Error(
                    orderData.message || "Unable to create Razorpay order"
                );
            }

            const order = orderData.order;

            if (!order?.id) {
                throw new Error("Razorpay order ID was not returned");
            }

            // STEP 4: GET SAVED CLIENT DETAILS
            let savedClient = {};

            try {
                savedClient = JSON.parse(
                    localStorage.getItem("unfazedClient") || "{}"
                );
            } catch {
                savedClient = {};
            }

            const clientDetails = savedClient.client || savedClient;

            const clientName =
                clientDetails.name ||
                clientDetails.fullName ||
                "";

            const clientEmail =
                clientDetails.email ||
                "";

            const clientPhone =
                clientDetails.phone ||
                clientDetails.mobile ||
                clientDetails.phoneNumber ||
                clientDetails.contactNumber ||
                "";

            // STEP 5: OPEN RAZORPAY CHECKOUT
            const options = {
                key: razorpayKeyId,
                amount: order.amount,
                currency: order.currency,
                name: "UNFAZED",
                description: selectedPackage.name,
                order_id: order.id,

                // PREFILL SAVED CLIENT INFORMATION
                prefill: {
                    name: clientName,
                    email: clientEmail,
                    ...(clientPhone
                        ? { contact: clientPhone }
                        : {})
                },

                theme: {
                    color: "#d6ad63"
                },

                modal: {
                    ondismiss: () => {
                        setPurchasingPackageId(null);
                    }
                },

                // STEP 6: VERIFY PAYMENT ON BACKEND
                handler: async (paymentResponse) => {
                    try {
                        const verifyResponse = await fetch(
                            `${API_URL}/razorpay/verify-payment`,
                            {
                                method: "POST",
                                headers: {
                                    "Content-Type": "application/json",
                                    Authorization: `Bearer ${token}`
                                },
                                body: JSON.stringify({
                                    purchaseId,
                                    razorpay_order_id:
                                        paymentResponse.razorpay_order_id,
                                    razorpay_payment_id:
                                        paymentResponse.razorpay_payment_id,
                                    razorpay_signature:
                                        paymentResponse.razorpay_signature
                                })
                            }
                        );

                        const verifyData = await verifyResponse.json();

                        if (!verifyResponse.ok) {
                            throw new Error(
                                verifyData.message ||
                                "Payment verification failed"
                            );
                        }

                        setSuccess(
                            `${selectedPackage.name} purchased successfully! Your package is activated.`
                        );

                    } catch (verificationError) {
                        setError(
                            verificationError.message ||
                            "Payment verification failed. Please contact your therapist."
                        );
                    } finally {
                        setPurchasingPackageId(null);
                    }
                }
            };

            const razorpay = new window.Razorpay(options);

            razorpay.on("payment.failed", (response) => {
                setError(
                    response.error?.description ||
                    "Payment failed. Please try again."
                );

                setPurchasingPackageId(null);
            });

            razorpay.open();

        } catch (err) {
            setError(err.message || "Unable to process your purchase");
            setPurchasingPackageId(null);
        }
    };

    return (
        <div className="client-packages-page">

            <div className="client-packages-header">

                <Link
                    to="/client-dashboard"
                    className="client-packages-back"
                >
                    <ArrowLeft size={18} />
                    Back to Dashboard
                </Link>

                <p className="client-packages-tag">
                    YOUR THERAPY JOURNEY
                </p>

                <h1>Therapy Packages</h1>

                <p>
                    Explore the therapy packages offered by your therapist.
                </p>

            </div>

            {error && (
                <div className="client-packages-alert error">
                    <AlertCircle size={18} />
                    {error}
                </div>
            )}

            {success && (
                <div className="client-packages-alert success">
                    <CheckCircle2 size={18} />
                    {success}
                </div>
            )}

            {loading ? (
                <div className="client-packages-empty">
                    Loading available packages...
                </div>
            ) : packages.length === 0 ? (
                <div className="client-packages-empty">
                    <Package size={42} />

                    <h3>No packages available</h3>

                    <p>
                        Your therapist has not published any active
                        therapy packages yet.
                    </p>
                </div>
            ) : (
                <div className="client-packages-grid">

                    {packages.map((item) => (
                        <div
                            className="client-package-card"
                            key={item._id}
                        >

                            <div className="client-package-icon">
                                <Package size={24} />
                            </div>

                            <span className="client-package-label">
                                THERAPY PACKAGE
                            </span>

                            <h2>{item.name}</h2>

                            <p className="client-package-description">
                                {item.description}
                            </p>

                            <div className="client-package-price">
                                <IndianRupee size={23} />
                                {Number(item.price).toLocaleString("en-IN")}
                            </div>

                            <div className="client-package-details">

                                <div>
                                    <CheckCircle2 size={17} />
                                    <span>
                                        {item.sessions} therapy sessions
                                    </span>
                                </div>

                                <div>
                                    <CalendarDays size={17} />
                                    <span>
                                        Valid for {item.validityDays} days
                                    </span>
                                </div>

                                <div>
                                    <Layers size={17} />
                                    <span>
                                        Structured therapy package
                                    </span>
                                </div>

                            </div>

                            <button
                                type="button"
                                className="client-package-buy-button"
                                onClick={() => handlePurchase(item)}
                                disabled={purchasingPackageId !== null}
                            >
                                {purchasingPackageId === item._id ? (
                                    <>
                                        <Loader2 size={18} />
                                        Processing...
                                    </>
                                ) : (
                                    <>
                                        <CreditCard size={18} />
                                        Buy Package
                                    </>
                                )}
                            </button>

                            <div className="client-package-note">
                                <p>
                                    Secure payment powered by Razorpay.
                                </p>
                            </div>

                        </div>
                    ))}

                </div>
            )}

        </div>
    );
}

export default ClientPackages;
