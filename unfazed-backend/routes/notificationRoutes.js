const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const clientAuthMiddleware = require("../middleware/clientAuthMiddleware");
const {
    listNotifications,
    getUnreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    getNotificationSettings,
    updateNotificationSettings,
    getDeliveryHistory
} = require("../controllers/notificationController");

const router = express.Router();
const therapistRouter = express.Router();
const clientRouter = express.Router();

function registerNotificationRoutes(target, role, middleware) {
    target.use(middleware);
    target.get("/", listNotifications(role));
    target.get("/unread-count", getUnreadCount(role));
    target.patch("/read-all", markAllNotificationsRead(role));
    target.patch("/:notificationId/read", markNotificationRead(role));
    target.delete("/:notificationId", deleteNotification(role));
}

registerNotificationRoutes(therapistRouter, "therapist", authMiddleware);
registerNotificationRoutes(clientRouter, "client", clientAuthMiddleware);
therapistRouter.get("/settings", getNotificationSettings);
therapistRouter.put("/settings", updateNotificationSettings);
therapistRouter.get("/delivery-history", getDeliveryHistory);

router.use("/therapist", therapistRouter);
router.use("/client", clientRouter);

module.exports = router;
