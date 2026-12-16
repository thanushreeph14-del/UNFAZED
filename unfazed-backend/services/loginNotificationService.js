const emailService = require("./emailService");

async function notifySuccessfulLogin(details) {
    const { role } = details;
    try {
        const result = await emailService.sendLoginNotificationEmail(details);
        if (result?.status !== "sent") {
            console.warn("New login email notification was not sent.", {
                role,
                outcome: result?.status === "not_configured"
                    ? "not_configured"
                    : "failed"
            });
        }
    } catch {
        console.error("New login email notification failed.", {
            role,
            outcome: "failed"
        });
    }
}

module.exports = {
    notifySuccessfulLogin
};
