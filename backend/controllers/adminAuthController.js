import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { asString } from "../utils/security.js";

const signAdminToken = (role = "admin") => {
  const payload = { id: "admin", role };
  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "7d",
  });
};

const sha256 = (v) => crypto.createHash("sha256").update(String(v)).digest();

export const adminLogin = async (req, res) => {
  try {
    const email = asString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const adminEmail = asString(process.env.ADMIN_EMAIL, 160).toLowerCase();
    const adminHash = String(process.env.ADMIN_PASSWORD_HASH || "").trim();
    const adminPassword = String(process.env.ADMIN_PASSWORD || "");

    if (!adminEmail || (!adminHash && !adminPassword)) {
      return res
        .status(503)
        .json({ success: false, message: "Admin login is not configured." });
    }

    if (!email || !password) {
      return res
        .status(400)
        .json({ success: false, message: "Provide email and password" });
    }

    if (password.length > 128) {
      return res
        .status(401)
        .json({ success: false, message: "Invalid admin credentials" });
    }

    const emailOk = crypto.timingSafeEqual(sha256(email), sha256(adminEmail));
    let passwordOk = false;
    if (adminHash) {
      passwordOk = await bcrypt.compare(password, adminHash);
    } else {
      passwordOk = crypto.timingSafeEqual(sha256(password), sha256(adminPassword));
    }

    if (!emailOk || !passwordOk) {
      return res
        .status(401)
        .json({ success: false, message: "Invalid admin credentials" });
    }

    const token = signAdminToken("admin");
    res.json({
      success: true,
      token,
      user: { email: process.env.ADMIN_EMAIL, name: "Admin" },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: "Server error" });
  }
};
