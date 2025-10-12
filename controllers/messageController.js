const Messages = require("../models/MessageModel");
const mongoose = require("mongoose");
const { getSocketIO, getOnlineUsers } = require("../utils/socket");

// Hàm helper để validate UUID
const isValidUUID = (uuid) => {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(uuid);
};

// Hàm helper để chuẩn bị dữ liệu tin nhắn trả về
const formatMessage = (msg, currentUserId) => ({
  _id: msg._id,
  fromSelf: msg.sender ? msg.sender.toString() === currentUserId : false,
  sender: msg.sender ? msg.sender.toString() : null,
  message: msg.message.text,
  fileUrls: msg.message.files.map((file) => file.url),
  fileTypes: msg.message.files.map((file) => file.type),
  emoji: msg.message.emoji || "",
  createdAt: msg.createdAt,
  recalled: msg.recalled || false,
});

// Lấy tin nhắn giữa hai người dùng
module.exports.getMessages = async (req, res, next) => {
  try {
    const { from, to } = req.body;

    // Validate UUID
    if (!isValidUUID(from)) {
      return res.status(400).json({ msg: "Invalid sender UUID" });
    }

    if (!isValidUUID(to)) {
      return res.status(400).json({ msg: "Invalid recipient UUID" });
    }

    const messages = await Messages.find({
      users: { $all: [from, to] },
      groupId: null,
      deletedFor: { $ne: from },
    }).sort({ updatedAt: 1 });

    const projectedMessages = messages.map((msg) => formatMessage(msg, from));

    res.json(projectedMessages);
  } catch (ex) {
    console.error("[getMessages] Error:", ex);
    next(ex);
  }
};

// Gửi tin nhắn mới
module.exports.addMessage = async (req, res, next) => {
  try {
    const { from, to, message, files, isGif, replyTo } = req.body;

    if (!req.body) {
      return res.status(400).json({ msg: "Request body is missing" });
    }

    // Validate UUIDs
    if (!isValidUUID(from)) {
      return res.status(400).json({ msg: "Invalid sender UUID" });
    }

    if (!isValidUUID(to)) {
      return res.status(400).json({ msg: "Invalid recipient UUID" });
    }

    console.log(
      `📤 [addMessage] Sending message - From: ${from} - To: ${to} - Content: ${message} - IsGIF: ${isGif}`
    );

    // Chuẩn bị dữ liệu tin nhắn
    const messageData = {
      sender: from,
      users: [from, to],
      message: {
        text: message || "",
        files: files
          ? files.map((file) => ({
              url: file.location,
              type: file.mimetype,
            }))
          : isGif
          ? [{ url: message, type: "image/gif" }]
          : [],
      },
    };

    // Xử lý reply
    let repliedToMessage = null;
    if (replyTo && mongoose.Types.ObjectId.isValid(replyTo)) {
      messageData.replyTo = replyTo;
      repliedToMessage = await Messages.findById(replyTo).populate(
        "sender",
        "fullName avatar"
      );
    }

    // Lưu tin nhắn
    const savedMessage = await Messages.create(messageData);

    console.log(
      `✅ [addMessage] Message saved - ID: ${savedMessage._id} - Content: ${savedMessage.message.text}`
    );

    // Gửi tin nhắn qua socket
    const io = getSocketIO();
    const onlineUsers = getOnlineUsers();
    const recipientSocket = onlineUsers.get(to);

    if (io && recipientSocket) {
      const socketData = {
        from: savedMessage.sender.toString(),
        to,
        message: savedMessage.message.text,
        fileUrls: savedMessage.message.files.map((f) => f.url),
        fileTypes: savedMessage.message.files.map((f) => f.type),
        isImage: savedMessage.message.files.some((f) =>
          f.type.startsWith("image/")
        ),
        createdAt: savedMessage.createdAt,
        _id: savedMessage._id,
        replyTo: repliedToMessage
          ? {
              _id: repliedToMessage._id.toString(),
              message: repliedToMessage.message.text,
              senderId: repliedToMessage.sender.toString(),
              sender: {
                _id: repliedToMessage.sender._id.toString(),
                fullName: repliedToMessage.sender.fullName,
                avatar: repliedToMessage.sender.avatar,
              },
              createdAt: repliedToMessage.createdAt,
              fileUrls: repliedToMessage.message.files.map((f) => f.url),
              fileTypes: repliedToMessage.message.files.map((f) => f.type),
            }
          : null,
      };

      io.to(recipientSocket).emit("msg-receive", socketData);
    }

    // Trả về response
    return res.json({
      msg: "Message added successfully",
      message: {
        _id: savedMessage._id,
        message: savedMessage.message.text,
        fileUrls: savedMessage.message.files.map((file) => file.url),
        fileTypes: savedMessage.message.files.map((file) => file.type),
        createdAt: savedMessage.createdAt,
        from: savedMessage.sender,
        to,
        replyTo: repliedToMessage
          ? {
              _id: repliedToMessage._id.toString(),
              message: repliedToMessage.message.text,
              senderId: repliedToMessage.sender.toString(),
              sender: {
                _id: repliedToMessage.sender._id.toString(),
                fullName: repliedToMessage.sender.fullName,
                avatar: repliedToMessage.sender.avatar,
              },
              createdAt: repliedToMessage.createdAt,
              fileUrls: repliedToMessage.message.files.map((f) => f.url),
              fileTypes: repliedToMessage.message.files.map((f) => f.type),
            }
          : null,
      },
    });
  } catch (ex) {
    console.error("[addMessage] Error:", ex.stack);
    res.status(500).json({ msg: "Internal Server Error", error: ex.message });
  }
};

// Gửi tin nhắn media (hình ảnh, file, GIF)
module.exports.sendMediaMessage = async (req, res, next) => {
  try {
    const { from, to, emoji, text } = req.body;
    const files = req.files || [];

    if (!req.body) {
      return res.status(400).json({ msg: "Request body is missing" });
    }

    // Validate UUIDs
    if (!isValidUUID(from)) {
      return res.status(400).json({ msg: "Invalid sender UUID" });
    }

    if (!isValidUUID(to)) {
      return res.status(400).json({ msg: "Invalid recipient UUID" });
    }

    console.log("Received request body:", req.body);
    console.log("Received files:", req.files);

    let messageFiles = [];

    // Xử lý tệp được tải lên
    if (files.length > 0) {
      messageFiles = files.map((file) => ({
        url: file.location,
        type: file.mimetype,
      }));
    }
    // Xử lý URL media (GIF)
    else if (req.body.mediaUrls) {
      try {
        const providedMedia = JSON.parse(req.body.mediaUrls);
        if (Array.isArray(providedMedia)) {
          messageFiles = providedMedia.map((media) => ({
            url: media.url,
            type: media.type,
          }));
        }
      } catch (error) {
        console.error("Error parsing mediaUrls:", error);
      }
    }

    const messageData = {
      sender: from,
      users: [from, to],
      message: {
        text: text || "",
        emoji: emoji || "",
        files: messageFiles,
      },
    };

    console.log("Saving message to DB:", messageData);
    const message = await Messages.create(messageData);
    console.log("Message saved:", message);

    // Gửi tin nhắn qua socket
    const io = getSocketIO();
    const onlineUsers = getOnlineUsers();
    const recipientSocket = onlineUsers.get(to);

    if (io && recipientSocket) {
      console.log(
        `📤 Emitting msg-receive to ${to} via socket ${recipientSocket}`
      );

      io.to(recipientSocket).emit("msg-receive", {
        from: message.sender.toString(),
        to,
        message: message.message.text,
        emoji: message.message.emoji,
        fileUrls: message.message.files.map((f) => f.url),
        fileTypes: message.message.files.map((f) => f.type),
        isImage: message.message.files.some((f) => f.type.startsWith("image/")),
        createdAt: message.createdAt,
        _id: message._id.toString(),
      });
    } else {
      console.log(`⚠️ Recipient ${to} not online or socket not found`);
    }

    res.json({
      msg: "Media message sent",
      message: {
        _id: message._id,
        from: message.sender.toString(),
        to,
        message: message.message.text,
        emoji: message.message.emoji,
        fileUrls: message.message.files.map((f) => f.url),
        fileTypes: message.message.files.map((f) => f.type),
        createdAt: message.createdAt,
      },
    });
  } catch (ex) {
    console.error("Error in sendMediaMessage:", ex.stack);
    res.status(500).json({ msg: "Internal Server Error", error: ex.message });
  }
};

// Lấy tất cả tin nhắn của một user
module.exports.getMessagesByUser = async (req, res, next) => {
  try {
    const { userId } = req.params;

    // Validate UUID
    if (!isValidUUID(userId)) {
      return res.status(400).json({ msg: "Invalid user UUID" });
    }

    const messages = await Messages.find({
      users: userId,
      deletedFor: { $ne: userId },
    }).sort({ createdAt: -1 });

    const projectedMessages = messages.map((msg) => ({
      ...formatMessage(msg, userId),
      users: msg.users,
    }));

    res.json(projectedMessages);
  } catch (ex) {
    console.error("Error in getMessagesByUser:", ex);
    next(ex);
  }
};

// Xóa lịch sử chat giữa hai người dùng
module.exports.deleteConversation = async (req, res, next) => {
  try {
    const { userId1, userId2 } = req.body;

    if (!userId1 || !userId2) {
      return res.status(400).json({ msg: "Missing userId1 or userId2" });
    }

    // Validate UUIDs
    if (!isValidUUID(userId1)) {
      return res.status(400).json({ msg: "Invalid userId1 UUID" });
    }

    if (!isValidUUID(userId2)) {
      return res.status(400).json({ msg: "Invalid userId2 UUID" });
    }

    const result = await Messages.deleteMany({
      users: { $all: [userId1, userId2] },
    });

    if (result.deletedCount > 0) {
      return res.json({
        msg: "Conversation deleted successfully",
        deletedCount: result.deletedCount,
      });
    } else {
      return res.status(404).json({ msg: "No messages found to delete" });
    }
  } catch (ex) {
    console.error("Error in deleteConversation:", ex);
    next(ex);
  }
};

// Lấy tin nhắn cuối cùng của mỗi cuộc hội thoại
module.exports.getLastMessagesPerUser = async (req, res, next) => {
  try {
    const { userId } = req.params;
    console.log(`Starting getLastMessagesPerUser for userId: ${userId}`);

    // Validate UUID
    if (!isValidUUID(userId)) {
      return res.status(400).json({ msg: "Invalid user UUID" });
    }

    // Aggregate pipeline để lấy tin nhắn cuối cùng của mỗi conversation
    const personalMessages = await Messages.aggregate([
      {
        $match: {
          users: userId, // userId là UUID string
          $expr: { $eq: [{ $size: "$users" }, 2] },
        },
      },
      {
        $addFields: {
          // Normalize users array để so sánh dễ dàng
          normalizedUsers: {
            $sortArray: {
              input: "$users",
              sortBy: 1,
            },
          },
        },
      },
      {
        $sort: { createdAt: -1 },
      },
      {
        $group: {
          _id: "$normalizedUsers",
          message: { $first: "$message.text" },
          sender: { $first: "$sender" },
          createdAt: { $first: "$createdAt" },
          recalled: { $first: "$recalled" },
          messageId: { $first: "$_id" },
          users: { $first: "$users" },
          files: { $first: "$message.files" },
          emoji: { $first: "$message.emoji" },
        },
      },
      {
        $project: {
          _id: "$messageId",
          users: 1,
          fromSelf: {
            $cond: {
              if: { $eq: ["$sender", null] },
              then: false,
              else: { $eq: ["$sender", userId] }, // So sánh UUID string
            },
          },
          message: 1,
          fileUrls: {
            $ifNull: [
              {
                $map: {
                  input: "$files",
                  as: "file",
                  in: "$$file.url",
                },
              },
              [],
            ],
          },
          fileTypes: {
            $ifNull: [
              {
                $map: {
                  input: "$files",
                  as: "file",
                  in: "$$file.type",
                },
              },
              [],
            ],
          },
          emoji: { $ifNull: ["$emoji", ""] },
          createdAt: 1,
          recalled: { $ifNull: ["$recalled", false] },
        },
      },
      {
        $sort: { createdAt: -1 },
      },
    ]);

    console.log(
      `Found ${personalMessages.length} conversations:`,
      JSON.stringify(personalMessages, null, 2)
    );

    res.json(personalMessages);
  } catch (ex) {
    console.error("Error in getLastMessagesPerUser:", ex);
    next(ex);
  }
};
