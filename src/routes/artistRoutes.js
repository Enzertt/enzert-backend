import express from "express";
import Album from "../models/Album.js";
import Story from "../models/Story.js";

const router = express.Router();

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

router.get("/", async (req, res) => {
  try {
    const [albums, stories] = await Promise.all([
      Album.find().select("artist title coverImage year genre"),
      Story.find().select("artistOrigin title"),
    ]);

    const artists = new Map();

    function entry(name) {
      const trimmed = name.trim();
      if (!artists.has(trimmed)) {
        artists.set(trimmed, {
          name: trimmed,
          slug: trimmed,
          albumCount: 0,
          storyCount: 0,
          coverImage: "",
        });
      }
      return artists.get(trimmed);
    }

    for (const album of albums) {
      if (!album.artist?.trim()) continue;
      const artist = entry(album.artist);
      artist.albumCount += 1;
      if (!artist.coverImage && album.coverImage) {
        artist.coverImage = album.coverImage;
      }
    }

    for (const story of stories) {
      if (!story.artistOrigin?.trim()) continue;
      entry(story.artistOrigin).storyCount += 1;
    }

    res.json(
      [...artists.values()].sort((a, b) => a.name.localeCompare(b.name)),
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get("/:slug", async (req, res) => {
  try {
    const name = decodeURIComponent(req.params.slug);
    const pattern = new RegExp(`^${escapeRegex(name)}$`, "i");
    const [albums, stories] = await Promise.all([
      Album.find({ artist: pattern }).sort({ year: -1, createdAt: -1 }),
      Story.find({ artistOrigin: pattern }).sort({ createdAt: -1 }),
    ]);

    if (!albums.length && !stories.length) {
      return res.status(404).json({ message: "Artist not found" });
    }

    res.json({
      name: albums[0]?.artist || stories[0]?.artistOrigin,
      albums,
      stories,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
