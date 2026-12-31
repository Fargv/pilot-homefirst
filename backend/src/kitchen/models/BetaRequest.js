import mongoose from "mongoose";

const schema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  household: { type: String, required: true },
  people: { type: String, required: true },
  routine: { type: String, required: true },
  message: { type: String, maxlength: 280 },
  consentAt: { type: Date, required: true },
  consentVersion: { type: String, required: true },
  status: { type: String, enum: ["pending", "accepted", "rejected"], default: "pending" },
  notification: { type: String, enum: ["pending", "sent", "failed"], default: "pending" },
  history: [{ action: String, at: Date }],
  deleteAt: { type: Date, expires: 0 }
}, { timestamps: true });

export const BetaRequest = mongoose.model("BetaRequest", schema);
