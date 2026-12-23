import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/User.js";

const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ success: false, message: "Not authorized" });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });

    // For customer accounts, confirm the account still exists and the session hasn't been revoked by a password reset.
    if (decoded.role !== "admin" && mongoose.isValidObjectId(decoded.id) && mongoose.connection.readyState === 1) {
      const user = await User.findById(decoded.id).select("_id tokenVersion").lean();
      if (!user) {
        return res.status(401).json({ success: false, message: "Account not found. Please sign in again." });
      }
      if (Number(decoded.tv || 0) !== Number(user.tokenVersion || 0)) {
        return res.status(401).json({ success: false, message: "Session expired. Please sign in again." });
      }
    }

    req.userId = decoded.id;
    req.userRole = decoded.role;
    next();
  } catch (err) {
    res.status(401).json({ success: false, message: "Token invalid or expired" });
  }
};

/** Guests pass through without a user; a token that is sent must still be valid. */
export const optionalAuth = (req, res, next) => (req.headers.authorization ? protect(req, res, next) : next());

export const adminOnly = (req, res, next) => {
  if (req.userRole !== "admin" || req.userId !== "admin") {
    return res.status(403).json({ success: false, message: "Admin access only." });
  }
  next();
};

export default protect;