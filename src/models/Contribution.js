import mongoose from "mongoose";

const contributionSchema = new mongoose.Schema(
  {
    submissionType: {
      type: String,
      enum: ["song", "album", "story"],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    artistOrigin: {
      type: String,
      default: "",
      trim: true,
    },
    scaleQenet: {
      type: String,
      default: "",
      trim: true,
    },
    historicalContext: {
      type: String,
      default: "",
      trim: true,
    },
    fileUrl: {
      type: String,
      default: "",
    },
    coverUrl: {
      type: String,
      default: "",
    },
    tracks: [
      {
        title: { type: String, trim: true, default: "" },
        audioUrl: { type: String, default: "" },
      },
    ],
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    status: {
      type: String,
      enum: ["draft", "pending", "approved", "rejected"],
      default: "pending",
    },
    approvedAt: {
      type: Date,
    },
    publishedId: {
      type: mongoose.Schema.Types.ObjectId,
    },
    publishedModel: {
      type: String,
      enum: ["Album", "Story"],
    },
  },
  { timestamps: true },
);

export default mongoose.model("Contribution", contributionSchema);
