
const Razorpay = require("razorpay");

const keyId = process.env.RAZORPAY_KEY_ID?.trim();
const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

if (!keyId || !keySecret) {
    throw new Error("Razorpay credentials are missing.");
}

if (!keyId.startsWith("rzp_test_")) {
    throw new Error(
        "Expected Razorpay Test Mode credentials. Check RAZORPAY_KEY_ID."
    );
}

const razorpay = new Razorpay({
    key_id: keyId,
    key_secret: keySecret
});

module.exports = razorpay;
