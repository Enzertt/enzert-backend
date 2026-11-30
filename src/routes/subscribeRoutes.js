import express from "express";
import Subscriber from "../models/Subscriber.js";

const router = express.Router();

router.post("/", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: "Please provide a valid email" });
    }

    const existing = await Subscriber.findOne({ email });

    if (existing) {
      return res.json({ message: "You are already on the journal list" });
    }

    await Subscriber.create({ email });
    res.status(201).json({ message: "Subscribed to the preservation journal" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
