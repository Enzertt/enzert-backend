import express from "express";
import multer from "multer";
import Contribution from "../models/Contribution.js";
import Album from "../models/Album.js";
import Story from "../models/Story.js";
import cloudinary from "../config/cloudinary.js";
import { optionalAuth, requireAdmin } from "../middleware/auth.js";

const DEFAULT_COVER = "/instruments/krarf.png";

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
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
    const album = await Album.create({
      title: contribution.title,
      artist: contribution.artistOrigin,
      genre: contribution.scaleQenet,
      description: contribution.historicalContext,
      coverImage: isImage ? fileUrl : DEFAULT_COVER,
      tracks:
        fileUrl && !isImage
          ? [
              {
                title: contribution.title,
                duration: "",
                audioUrl: fileUrl,
              },
            ]
          : [],
    });

    contribution.status = "approved";
    contribution.publishedId = album._id;
    contribution.publishedModel = "Album";
    await contribution.save();

    res.json({ message: "Album published", contribution, album });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post("/", optionalAuth, upload.single("file"), async (req, res) => {
  try {
    const {
      submissionType,
      title,
      artistOrigin,
      scaleQenet,
      historicalContext,
    } = req.body;

    if (!submissionType || !title || !artistOrigin || !historicalContext) {
      return res
        .status(400)
        .json({ message: "Please complete all required fields" });
    }

    let fileUrl = "";
    if (req.file) {
      const result = await new Promise((resolve, reject) => {
        cloudinary.uploader
          .upload_stream(
            { resource_type: "auto", folder: "enzert/contributions" },
            (error, uploadResult) => {
              if (error) reject(error);
              else resolve(uploadResult);
            },
          )
          .end(req.file.buffer);
      });
      fileUrl = result.secure_url;
    }

    const contribution = await Contribution.create({
      submissionType,
      title,
      artistOrigin,
      scaleQenet,
      historicalContext,
      fileUrl,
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
