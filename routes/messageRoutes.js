const express = require("express");
const {
  addMessage,
  getMessages,
  deleteMessageById,
  recallMessageById,
  forwardMessage,
  sendMediaMessage,
  deleteMessageForMe,
  getMessagesByUser,
  getLastMessagesPerUser,
  deleteConversation,
  reactToMessage,
  pinMessage,
  unpinMessage,
  getPinnedMessages,
  deleteAllMessagesForMe,
  votePoll,
  createPoll,
  getPolls,
  removeVote,
} = require("../controllers/messageController");
const uploadAndDownload = require("../middlewares/uploadAndDowload");
const router = express.Router();

router.post("/addmsg", addMessage);
router.post("/getmsg", getMessages);
router.get("/usermessages/:userId", getMessagesByUser);
router.get("/lastmessages/:userId", getLastMessagesPerUser);
router.post("/delete-conversation", deleteConversation);
router.post("/sendmedia", uploadAndDownload, sendMediaMessage);
module.exports = router;
