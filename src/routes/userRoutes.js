import express from "express";
import User from "../models/User.js";
import Follow from "../models/Follow.js";
import Contribution from "../models/Contribution.js";
import auth, { optionalAuth } from "../middleware/auth.js";

const router = express.Router();

async function rankedContributors(match, limit) {
  const rows = await Contribution.aggregate([
    { $match: { ...match, userId: { $ne: null } } },
    { $group: { _id: "$userId", count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: limit },
  ]);
  const users = await User.find({ _id: { $in: rows.map((row) => row._id) } }).select("username");
  const names = new Map(users.map((user) => [String(user._id), user.username]));
  return rows
    .map((row) => ({
      username: names.get(String(row._id)) || "Archivist",
      count: row.count,
    }))
    .filter((row) => row.username);
}

router.get("/top", async (req, res) => {
  try {
    res.json(await rankedContributors({ status: "approved" }, 8));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get("/week", async (req, res) => {
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const rows = await rankedContributors(
      {
        status: "approved",
        $or: [
          { approvedAt: { $gte: since } },
          { approvedAt: { $exists: false }, updatedAt: { $gte: since } },
        ],
      },
      1,
    );
    res.json(rows[0] || null);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get("/:username", optionalAuth, async (req, res) => {
  try {
    const user = await User.findOne({ username: req.params.username }).select("username");
    if (!user) return res.status(404).json({ message: "Person not found" });

    const [followers, following, contributions, isFollowing] = await Promise.all([
      Follow.countDocuments({ following: user._id }),
      Follow.countDocuments({ follower: user._id }),
      Contribution.find({ userId: user._id, status: "approved" })
        .sort({ approvedAt: -1, updatedAt: -1 })
        .select("title submissionType approvedAt"),
      req.user
        ? Follow.exists({ follower: req.user.userId, following: user._id })
        : false,
    ]);

    res.json({
      username: user.username,
      followers,
      following,
      isFollowing: Boolean(isFollowing),
      contributions,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post("/:username/follow", auth, async (req, res) => {
  try {
    const user = await User.findOne({ username: req.params.username }).select("_id");
    if (!user) return res.status(404).json({ message: "Person not found" });
    if (String(user._id) === String(req.user.userId)) {
      return res.status(400).json({ message: "You cannot follow yourself" });
    }
    await Follow.updateOne(
      { follower: req.user.userId, following: user._id },
      { $setOnInsert: { follower: req.user.userId, following: user._id } },
      { upsert: true },
    );
    res.json({ following: true });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.delete("/:username/follow", auth, async (req, res) => {
  try {
    const user = await User.findOne({ username: req.params.username }).select("_id");
    if (!user) return res.status(404).json({ message: "Person not found" });
    await Follow.deleteOne({ follower: req.user.userId, following: user._id });
    res.json({ following: false });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
