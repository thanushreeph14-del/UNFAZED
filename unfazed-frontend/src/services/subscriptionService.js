import API_URL from "./api";
import { authenticatedFetch } from "./authSession";

async function subscriptionRequest(path, options = {}) {
    const response = await authenticatedFetch("therapist", `${API_URL}/subscription${path}`, {
        ...options,
        headers: {
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...options.headers
        }
    });

    const data = await response.json();
    if (!response.ok) {
        const error = new Error(data.message || "Subscription request failed");
        error.code = data.code;
        error.status = response.status;
        error.requiredTier = data.requiredTier;
        throw error;
    }
    return data;
}

export const getSubscription = () => subscriptionRequest("");
export const getSubscriptionTiers = () => subscriptionRequest("/tiers");
export const getSubscriptionUsage = () => subscriptionRequest("/usage");
export const getSubscriptionFeatures = () => subscriptionRequest("/features");
export const getBasicFinancialSummary = () =>
    subscriptionRequest("/financial-summary");
export const createRazorpaySubscription = (tier) =>
    subscriptionRequest("/razorpay/create", {
        method: "POST",
        body: JSON.stringify({ tier })
    });
export const verifyRazorpaySubscription = (payment) =>
    subscriptionRequest("/razorpay/verify", {
        method: "POST",
        body: JSON.stringify(payment)
    });
export const reconcileRazorpaySubscription = () =>
    subscriptionRequest("/razorpay/reconcile", { method: "POST" });
export const cancelSubscription = () =>
    subscriptionRequest("/cancel", { method: "POST" });
