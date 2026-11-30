import mongoose from "mongoose";

const chatMessageSchema = new mongoose.Schema(
  {
    room: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ChatRoom",
      required: true,
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    replyTo: { type: mongoose.Schema.Types.ObjectId, ref: "ChatMessage", default: null },
    forwarded: { type: Boolean, default: false },
    pinned: { type: Boolean, default: false },
    editedAt: { type: Date },
  },
  { timestamps: true },
);

chatMessageSchema.index({ room: 1, createdAt: 1 });

export default mongoose.model("ChatMessage", chatMessageSchema);
