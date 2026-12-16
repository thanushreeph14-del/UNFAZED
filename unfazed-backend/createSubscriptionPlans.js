
require("dotenv").config();

const razorpay = require("./config/razorpay");

const plans = [
    {
        tier: "professional",
        name: "UNFAZED Professional",
        amount: 49900,
        description: "UNFAZED Professional monthly subscription"
    },
    {
        tier: "premium",
        name: "UNFAZED Premium",
        amount: 99900,
        description: "UNFAZED Premium monthly subscription"
    }
];

async function createPlans() {
    try {
        if (
            !process.env.RAZORPAY_KEY_ID ||
            !process.env.RAZORPAY_KEY_SECRET
        ) {
            throw new Error(
                "Razorpay API credentials are missing from backend .env"
            );
        }

        console.log("Creating UNFAZED Razorpay subscription plans...\n");

        for (const plan of plans) {
            console.log(`Checking ${plan.name}...`);

            const result = await razorpay.plans.create({
                period: "monthly",
                interval: 1,
                item: {
                    name: plan.name,
                    amount: plan.amount,
                    currency: "INR",
                    description: plan.description
                },
                notes: {
                    application: "UNFAZED",
                    tier: plan.tier
                }
            });

            console.log("\nPlan created successfully!");
            console.log("Tier:", plan.tier);
            console.log("Plan name:", plan.name);
            console.log("Amount:", `₹${plan.amount / 100}`);
            console.log("Plan ID:", result.id);
            console.log("-----------------------------------\n");
        }

        console.log("Plan creation process completed.");

    } catch (error) {
        console.error("\n================================");
        console.error("RAZORPAY PLAN CREATION FAILED");
        console.error("================================");

        console.error("Message:", error.message || "No message");
        console.error("Status:", error.statusCode || "Unavailable");

        if (error.error) {
            console.error(
                "Error details:",
                JSON.stringify(error.error, null, 2)
            );
        }

        if (error.response) {
            console.error(
                "Response:",
                JSON.stringify(error.response, null, 2)
            );
        }

        if (error.cause) {
            console.error("Cause:", error.cause.message || error.cause);
        }

        console.error("================================");

        process.exitCode = 1;
    }
}

createPlans();
