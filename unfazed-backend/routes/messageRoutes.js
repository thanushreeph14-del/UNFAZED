const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const clientAuthMiddleware = require("../middleware/clientAuthMiddleware");
const {
    getTherapistConversations,
    getClientConversations,
    getTherapistMessages,
    getClientMessages,
    createTherapistMessage,
    createClientMessage,
    markTherapistConversationRead,
    markClientConversationRead
} = require("../controllers/messageController");

const router = express.Router();
const therapistRouter = express.Router();
const clientRouter = express.Router();

therapistRouter.use(authMiddleware);
therapistRouter.get("/conversations", getTherapistConversations);
therapistRouter.patch(
    "/:clientId/read",
    markTherapistConversationRead
);
therapistRouter.get("/:clientId", getTherapistMessages);
therapistRouter.post("/:clientId", createTherapistMessage);

clientRouter.use(clientAuthMiddleware);
clientRouter.get("/conversations", getClientConversations);
clientRouter.patch("/read", markClientConversationRead);
clientRouter.get("/", getClientMessages);
clientRouter.post("/", createClientMessage);

router.use("/therapist", therapistRouter);
router.use("/client", clientRouter);

module.exports = router;
