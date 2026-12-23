import User from "../models/User.js";
import Order, { PLACED } from "../models/Order.js";

// GET /api/admin/users — every registered customer account, newest first (admin only).
export const listUsers = async (req, res) => {
  try {
    const users = await User.find({})
      .select("name email provider avatar isVerified addresses createdAt updatedAt lastLoginAt")
      .sort({ createdAt: -1 })
      .lean();

    const orderStats = await Order.aggregate([
      { $match: { userId: { $ne: null }, ...PLACED } },
      { $group: { _id: "$userId", orders: { $sum: 1 }, lastOrderAt: { $max: "$createdAt" } } },
    ]);
    const statsById = new Map(orderStats.map((o) => [String(o._id), o]));

    const rows = users.map((u) => {
      const addresses = Array.isArray(u.addresses) ? u.addresses : [];
      const addr = addresses.find((a) => a.makeDefault) || addresses[0] || null;
      const stats = statsById.get(String(u._id));
      return {
        _id: u._id,
        name: u.name,
        email: u.email,
        provider: u.provider || "email",
        avatar: u.avatar || "",
        isVerified: !!u.isVerified,
        phone: addr?.phone ? `${addr.countryCode || ""} ${addr.phone}`.trim() : "",
        city: addr ? [addr.city, addr.state].filter(Boolean).join(", ") : "",
        addressCount: addresses.length,
        orders: stats?.orders || 0,
        lastOrderAt: stats?.lastOrderAt || null,
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt || null,
      };
    });

    res.status(200).json({ success: true, total: rows.length, users: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: "Could not load users. Please try again." });
  }
};
