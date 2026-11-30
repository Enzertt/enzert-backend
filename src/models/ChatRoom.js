import mongoose from "mongoose";

const chatRoomSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: "" },
    kind: {
      type: String,
      enum: ["general", "group", "dm"],
      required: true,
    },
    members: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    dmKey: { type: String, default: "" },
  },
  { timestamps: true },
);

chatRoomSchema.index({ dmKey: 1 }, { unique: true, partialFilterExpression: { dmKey: { $gt: "" } } });

export default mongoose.model("ChatRoom", chatRoomSchema);
