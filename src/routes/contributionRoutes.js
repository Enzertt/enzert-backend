import express from "express";
import multer from "multer";
import Contribution from "../models/Contribution.js";
import Album from "../models/Album.js";
import Story from "../models/Story.js";
import cloudinary from "../config/cloudinary.js";
import auth, { optionalAuth, requireAdmin } from "../middleware/auth.js";

const DEFAULT_COVER = "/instruments/krarf.png";

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

function uploadToCloudinary(file) {
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        { resource_type: "auto", folder: "enzert/contributions" },
        (error, uploadResult) => {
          if (error || !uploadResult) reject(error || new Error("Upload failed"));
          else resolve(uploadResult.secure_url);
        },
      )
      .end(file.buffer);
  });
}

router.get("/mine", auth, async (req, res) => {
  try {
    const contributions = await Contribution.find({ userId: req.user.userId }).sort({
      updatedAt: -1,
    });
    res.json(contributions);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch("/mine/:id", auth, async (req, res) => {
  try {
    const contribution = await Contribution.findById(req.params.id);
    if (!contribution) {
      return res.status(404).json({ message: "Contribution not found" });
    }
    if (String(contribution.userId) !== String(req.user.userId)) {
      return res.status(403).json({ message: "You can only edit your own drafts" });
    }
    if (contribution.status !== "draft") {
      return res.status(400).json({ message: "Only drafts can be edited" });
    }

    const fields = ["submissionType", "title", "artistOrigin", "scaleQenet", "historicalContext"];
    for (const field of fields) {
      if (req.body[field] !== undefined) contribution[field] = req.body[field];
    }
    if (req.body.status === "pending") {
      if (!contribution.title || !contribution.artistOrigin || !contribution.historicalContext) {
        return res.status(400).json({ message: "Finish the draft before submitting" });
      }
      contribution.status = "pending";
    }
    await contribution.save();
    res.json(contribution);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get("/", requireAdmin, async (req, res) => {
  try {
    const contributions = await Contribution.find().sort({ createdAt: -1 });
    res.json(contributions);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch("/:id", requireAdmin, async (req, res) => {
  try {
    const { status } = req.body;

    if (!["approved", "rejected"].includes(status)) {
      return res
        .status(400)
        .json({ message: "Status must be approved or rejected" });
    }

    const contribution = await Contribution.findById(req.params.id);

    if (!contribution) {
      return res.status(404).json({ message: "Contribution not found" });
    }

    if (contribution.status !== "pending") {
      return res
        .status(400)
        .json({ message: "This contribution has already been reviewed" });
    }

    if (status === "rejected") {
      contribution.status = "rejected";
      await contribution.save();
      return res.json({ message: "Contribution rejected", contribution });
    }

    if (contribution.submissionType === "story") {
      const story = await Story.create({
        title: contribution.title,
        artistOrigin: contribution.artistOrigin,
        scaleQenet: contribution.scaleQenet,
        historicalContext: contribution.historicalContext,
        fileUrl: contribution.fileUrl,
        contributionId: contribution._id,
      });

      contribution.status = "approved";
      contribution.approvedAt = new Date();
      contribution.publishedId = story._id;
      contribution.publishedModel = "Story";
      await contribution.save();

      return res.json({
        message: "Oral history published",
        contribution,
        story,
      });
    }

    const fileUrl = contribution.fileUrl || "";
    const isImage = /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(fileUrl);
    const savedTracks = (contribution.tracks || []).filter((track) => track.audioUrl);
    const album = await Album.create({
      title: contribution.title,
      artist: contribution.artistOrigin,
      genre: contribution.scaleQenet,
      description: contribution.historicalContext,
      coverImage: contribution.coverUrl || (isImage ? fileUrl : DEFAULT_COVER),
      tracks:
        savedTracks.length > 0
          ? savedTracks.map((track) => ({
              title: track.title || contribution.title,
              duration: "",
              audioUrl: track.audioUrl,
            }))
          : fileUrl && !isImage
            ? [{ title: contribution.title, duration: "", audioUrl: fileUrl }]
            : [],
    });

    contribution.status = "approved";
    contribution.approvedAt = new Date();
    contribution.publishedId = album._id;
    contribution.publishedModel = "Album";
    await contribution.save();

    res.json({ message: "Album published", contribution, album });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post(
  "/",
  optionalAuth,
  upload.fields([
    { name: "file", maxCount: 1 },
    { name: "audio", maxCount: 1 },
    { name: "cover", maxCount: 1 },
    { name: "tracks", maxCount: 20 },
  ]),
  async (req, res) => {
  try {
    const {
      submissionType,
      title,
      artistOrigin,
      scaleQenet,
      historicalContext,
    } = req.body;

    const status = req.body.status === "draft" ? "draft" : "pending";
    if (!title || (status === "pending" && (!submissionType || !artistOrigin || !historicalContext))) {
      return res
        .status(400)
        .json({ message: "Please complete all required fields" });
    }

    const files = req.files || {};
    const storyFile = files.file?.[0];
    const audioFile = files.audio?.[0];
    const coverFile = files.cover?.[0];
    const trackFiles = files.tracks || [];
    let trackTitles = [];
    if (req.body.trackTitles) {
      try {
        const parsed = JSON.parse(req.body.trackTitles);
        trackTitles = Array.isArray(parsed) ? parsed.map((name) => String(name).trim()) : [];
      } catch {
        trackTitles = [];
      }
    }

    if (status === "pending" && submissionType === "song" && !audioFile) {
      return res.status(400).json({ message: "Add the music file" });
    }
    if (status === "pending" && submissionType === "album") {
      const complete =
        trackTitles.length > 0 &&
        trackTitles.length === trackFiles.length &&
        trackTitles.every((name) => name);
      if (!complete) {
        return res.status(400).json({ message: "Each track needs a title and a music file" });
      }
    }

    const fileUrl = storyFile ? await uploadToCloudinary(storyFile) : "";
    const coverUrl = coverFile ? await uploadToCloudinary(coverFile) : "";
    let tracks = [];
    if (submissionType === "song" && audioFile) {
      tracks = [{ title: String(title).trim(), audioUrl: await uploadToCloudinary(audioFile) }];
    } else if (submissionType === "album") {
      tracks = await Promise.all(
        trackFiles.map(async (file, index) => ({
          title: trackTitles[index] || "",
          audioUrl: await uploadToCloudinary(file),
        })),
      );
    }

    const contribution = await Contribution.create({
      submissionType,
      title,
      artistOrigin,
      scaleQenet,
      historicalContext,
      fileUrl,
      coverUrl,
      tracks,
      status,
      userId: req.user?.userId,
    });

    res
      .status(201)
      .json({
        message: "Contribution submitted for curator review",
        contribution,
      });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
