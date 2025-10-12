const mongoose = require("mongoose");

const Schema = mongoose.Schema;
const MessageSchema = new Schema(
  {
    message: {
      text: { type: String, default: "" },
      files: [
        {
          url: { type: String, default: "" },
          type: { type: String, default: "" },
        },
      ],
      emoji: { type: String, default: "" },
    },
    users: Array,
    sender: {
      type: String,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

const MessageModel = mongoose.model("message", MessageSchema);
module.exports = MessageModel;
