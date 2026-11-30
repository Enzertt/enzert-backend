import mongoose from "mongoose";

const storySchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    artistOrigin: {
      type: String,
      required: true,
      trim: true,
    },
    scaleQenet: {
      type: String,
      default: "",
      trim: true,
    },
    historicalContext: {
      type: String,
      required: true,
      trim: true,
    },
    fileUrl: {
      type: String,
      default: "",
    },
    region: {
      type: String,
      default: "",
      trim: true,
    },
    era: {
      type: String,
      default: "",
      trim: true,
    },
    contributionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Contribution",
    },
  },
  { timestamps: true },
);

export default mongoose.model("Story", storySchema);
