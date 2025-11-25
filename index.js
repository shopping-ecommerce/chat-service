const express = require("express");
const dotenv = require("dotenv");
const connectDB = require("./config/db");
const messageRoutes = require("./routes/messageRoutes");
const MessageModel = require("./models/MessageModel");
const cors = require("cors");
const morgan = require("morgan");
const http = require("http");
const { Server } = require("socket.io");
const {
  setSocketIO,
  setUserOnline,
  removeUserBySocketId,
  getOnlineUsers,
} = require("./utils/socket");

dotenv.config();
connectDB();

const app = express();
const ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:3000",
  "https://shoppingiuh.id.vn",
  "https://admin.shoppingiuh.id.vn",
  "https://shopping-fe.pages.dev", // nếu FE Pages dùng domain này thì giữ, không thì xoá
];
// app.use(cors());/
app.use(
  cors({
    origin: ALLOWED_ORIGINS,
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: false,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan("dev"));

app.use("/messages", messageRoutes);
const server = http.createServer(app);
const io = new Server(server, {
  path: "/socket.io", // 👈 THÊM DÒNG NÀY
  cors: {
    origin: ALLOWED_ORIGINS, // 👈 DÙNG CHUNG LIST BÊN TRÊN
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: false,
  },
});
setSocketIO(io);

// Lưu người dùng online
// global.onlineUsers = new Map();

io.on("connection", (socket) => {
  console.log("✅ Socket connected:", socket.id);

  socket.on("add-user", async (userId) => {
    console.log("🟢 User connected:", userId);
    try {
      // await UserModel.findByIdAndUpdate(userId, { status: "online" });
      console.log(`User ${userId} is online`);
      setUserOnline(userId, socket.id);
      console.log(
        "Current online users:",
        Array.from(getOnlineUsers().entries())
      );
      io.emit("userStatusUpdate", { userId, status: "online" });
    } catch (error) {
      console.error("Error updating user status to online:", error);
    }
  });
  // Sửa lại phần typing events
  socket.on("typing", (data) => {
    const { to, from } = data;
    const receiverSocketId = getOnlineUsers().get(to); // to là userId/sellerId nhận
    if (receiverSocketId) {
      io.to(receiverSocketId).emit("typing", { from, to }); // Dùng io.to thay vì socket.to
    }
  });

  socket.on("stop-typing", (data) => {
    const { to, from } = data;
    const receiverSocketId = getOnlineUsers().get(to);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit("stop-typing", { from, to });
    }
  });

  // Ngắt kết nối
  socket.on("disconnect", () => {
    console.log("❌ Socket disconnected:", socket.id);
    removeUserBySocketId(socket.id);
    console.log(
      "Current online users after disconnect:",
      Array.from(getOnlineUsers().entries())
    );
  });
});

const PORT = 5000;

server.listen(PORT, "0.0.0.0", () =>
  console.log(`🚀 Server chạy trên cổng ${PORT}`)
);
