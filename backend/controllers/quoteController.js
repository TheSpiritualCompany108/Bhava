import mongoose from "mongoose";
import Quote from "../models/Quote.js";
import { asString } from "../utils/security.js";

export const createQuote = async (req, res, next) => {
  try {
    const reflection = asString(req.body?.reflection, 2000);
    const text = asString(req.body?.text, 2000);
    const reference = asString(req.body?.reference, 300);
    const quote = await Quote.create({ reflection, text, reference, isActive: !!req.body?.isActive });
    res.status(201).json({ success: true, data: quote });
  } catch (err) {
    next(err);
  }
};

export const listQuotes = async (req, res, next) => {
  try {
    const quotes = await Quote.find().sort({ createdAt: -1 });
    res.json({ success: true, data: quotes });
  } catch (err) {
    next(err);
  }
};

export const getQuote = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid quote id" });
    }
    const quote = await Quote.findById(req.params.id);
    if (!quote)
      return res
        .status(404)
        .json({ success: false, message: "Quote not found" });
    res.json({ success: true, data: quote });
  } catch (err) {
    next(err);
  }
};

export const updateQuote = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid quote id" });
    }
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const updates = {};
    if (typeof body.reflection === "string") updates.reflection = body.reflection.trim().slice(0, 2000);
    if (typeof body.text === "string") updates.text = body.text.trim().slice(0, 2000);
    if (typeof body.reference === "string") updates.reference = body.reference.trim().slice(0, 300);
    if (typeof body.isActive === "boolean") updates.isActive = body.isActive;
    const quote = await Quote.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });
    if (!quote)
      return res
        .status(404)
        .json({ success: false, message: "Quote not found" });
    res.json({ success: true, data: quote });
  } catch (err) {
    next(err);
  }
};

export const deleteQuote = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid quote id" });
    }
    const quote = await Quote.findByIdAndDelete(req.params.id);
    if (!quote)
      return res
        .status(404)
        .json({ success: false, message: "Quote not found" });
    res.json({ success: true, message: "Quote deleted" });
  } catch (err) {
    next(err);
  }
};

// Public: quotes marked "Live" for the homepage rotation, falling back to all quotes
export const getLiveQuotes = async (req, res, next) => {
  try {
    let quotes = await Quote.find({ isActive: true }).sort({ createdAt: 1 });
    if (quotes.length === 0) quotes = await Quote.find().sort({ createdAt: 1 });
    res.json({ success: true, data: quotes });
  } catch (err) {
    next(err);
  }
};
