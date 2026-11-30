import express from "express";
import Story from "../models/Story.js";

const router = express.Router();

router.get("/", async (req, res) => {
  try {
    const query = String(req.query.q || "").trim();
    const pattern = { $regex: query, $options: "i" };
    const filter = query
      ? {
          $or: [
            { title: pattern },
            { artistOrigin: pattern },
            { scaleQenet: pattern },
            { historicalContext: pattern },
            { region: pattern },
            { era: pattern },
          ],
        }
      : {};

    const stories = await Story.find(filter).sort({ createdAt: -1 });
    res.json(stories);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const story = await Story.findById(req.params.id);

    if (!story) {
      return res.status(404).json({ message: "Oral history not found" });
    }

    res.json(story);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
