import express from "express";
import ChatRoom from "../models/ChatRoom.js";
import ChatMessage from "../models/ChatMessage.js";
import User from "../models/User.js";
import auth from "../middleware/auth.js";

const router = express.Router();

async function generalRoom() {
  const rooms = await ChatRoom.find({ kind: "general" }).sort({ createdAt: 1 });
  if (rooms.length === 0) {
    return ChatRoom.create({ name: "General", kind: "general", members: [] });
  }
  const [keep, ...extra] = rooms;
  if (extra.length > 0) {
    const extraIds = extra.map((room) => room._id);
    await ChatMessage.updateMany({ room: { $in: extraIds } }, { $set: { room: keep._id } });
    await ChatRoom.deleteMany({ _id: { $in: extraIds } });
  }
  return keep;
}

function canAccess(room, userId) {
  if (room.kind === "general") return true;
  return room.members.some((member) => String(member) === String(userId));
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

router.use(auth);

async function withPreviews(rooms) {
  const latest = await ChatMessage.aggregate([
    { $match: { room: { $in: rooms.map((room) => room._id) } } },
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: "$room",
        text: { $first: "$text" },
        createdAt: { $first: "$createdAt" },
        author: { $first: "$author" },
      },
    },
  ]);
  const authors = await User.find({
    _id: { $in: latest.map((row) => row.author) },
  }).select("username");
  const names = new Map(authors.map((user) => [String(user._id), user.username]));
  const previews = new Map(
    latest.map((row) => [
      String(row._id),
      {
        text: row.text,
        createdAt: row.createdAt,
        author: { username: names.get(String(row.author)) || "Archivist" },
      },
    ]),
  );
  return rooms.map((room) => ({
    _id: room._id,
    name: room.name,
    kind: room.kind,
    members: room.members,
    updatedAt: room.updatedAt,
    lastMessage: previews.get(String(room._id)) || null,
  }));
}

router.get("/rooms", async (req, res) => {
  try {
    const general = await (await generalRoom()).populate("members", "username");
    const rooms = await ChatRoom.find({
      $or: [{ kind: "general" }, { members: req.user.userId }],
    })
      .sort({ updatedAt: -1 })
      .populate("members", "username");
    const ordered = [general, ...rooms.filter((room) => room.kind !== "general")];
    res.json(await withPreviews(ordered));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get("/search", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim().slice(0, 60);
    if (!q) return res.json({ people: [], rooms: [] });
    const pattern = new RegExp(escapeRegex(q), "i");
    const matchedUsers = await User.find({
      $or: [{ username: pattern }, { email: pattern }],
    })
      .select("username")
      .limit(12);
    const people = matchedUsers
      .filter((person) => String(person._id) !== String(req.user.userId))
      .slice(0, 8);
    const matchedIds = matchedUsers.map((person) => person._id);
    const rooms = await ChatRoom.find({
      kind: { $in: ["group", "general"] },
      $or: [
        { name: pattern },
        { createdBy: { $in: matchedIds } },
        { members: { $in: matchedIds } },
      ],
    })
      .sort({ updatedAt: -1 })
      .limit(8)
      .populate("members", "username")
      .populate("createdBy", "username");
    const listed = await withPreviews(rooms);
    const userId = String(req.user.userId);
    res.json({
      people: people.map((person) => ({ username: person.username })),
      rooms: listed.map((room, index) => ({
        ...room,
        joined:
          room.kind === "general" ||
          (room.members || []).some((member) => String(member._id || member) === userId),
        createdBy: rooms[index].createdBy?.username || "",
      })),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post("/rooms", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    if (!name) return res.status(400).json({ message: "Name the room" });
    const usernames = Array.isArray(req.body.members) ? req.body.members : [];
    const people = await User.find({ username: { $in: usernames } }).select("_id");
    const members = [req.user.userId, ...people.map((person) => person._id)];
    const room = await ChatRoom.create({
      name,
      kind: "group",
      createdBy: req.user.userId,
      members,
    });
    res.status(201).json(await room.populate("members", "username"));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post("/dm", async (req, res) => {
  try {
    const other = await User.findOne({ username: req.body.username }).select("_id username");
    if (!other) return res.status(404).json({ message: "Person not found" });
    if (String(other._id) === String(req.user.userId)) {
      return res.status(400).json({ message: "Choose someone else" });
    }
    const dmKey = [String(req.user.userId), String(other._id)].sort().join(":");
    let room = await ChatRoom.findOne({ dmKey });
    if (!room) {
      room = await ChatRoom.create({
        name: other.username,
        kind: "dm",
        dmKey,
        members: [req.user.userId, other._id],
        createdBy: req.user.userId,
      });
    }
    res.json(await room.populate("members", "username"));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post("/rooms/:id/join", async (req, res) => {
  try {
    const room = await ChatRoom.findById(req.params.id);
    if (!room || room.kind === "dm") {
      return res.status(404).json({ message: "Room not found" });
    }
    if (!room.members.some((member) => String(member) === String(req.user.userId))) {
      room.members.push(req.user.userId);
      await room.save();
    }
    res.json(await room.populate("members", "username"));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post("/rooms/:id/members", async (req, res) => {
  try {
    const room = await ChatRoom.findById(req.params.id);
    if (!room || room.kind !== "group") {
      return res.status(404).json({ message: "Room not found" });
    }
    if (!canAccess(room, req.user.userId)) {
      return res.status(403).json({ message: "Join the room before adding people" });
    }
    const person = await User.findOne({ username: req.body.username }).select("_id");
    if (!person) return res.status(404).json({ message: "Person not found" });
    if (!room.members.some((member) => String(member) === String(person._id))) {
      room.members.push(person._id);
      await room.save();
    }
    res.json(await room.populate("members", "username"));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get("/rooms/:id/messages", async (req, res) => {
  try {
    const room = await ChatRoom.findById(req.params.id);
    if (!room || !canAccess(room, req.user.userId)) {
      return res.status(404).json({ message: "Room not found" });
    }
    const messages = await ChatMessage.find({ room: room._id })
      .sort({ createdAt: 1 })
      .limit(200)
      .populate("author", "username");
    res.json(messages);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post("/rooms/:id/messages", async (req, res) => {
  try {
    const text = String(req.body.text || "").trim();
    if (!text) return res.status(400).json({ message: "Write a message" });
    const room = await ChatRoom.findById(req.params.id);
    if (!room || !canAccess(room, req.user.userId)) {
      return res.status(404).json({ message: "Room not found" });
    }
    const message = await ChatMessage.create({
      room: room._id,
      author: req.user.userId,
      text,
    });
    room.updatedAt = new Date();
    await room.save();
    res.status(201).json(await message.populate("author", "username"));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
