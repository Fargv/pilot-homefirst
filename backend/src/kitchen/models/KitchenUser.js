import mongoose from "mongoose";
import { DEFAULT_THEME_ID, normalizeThemeId } from "../themeService.js";

const KitchenUserSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true },
    email: { type: String, lowercase: true, trim: true, default: undefined },
    firstName: { type: String, trim: true },
    lastName: { type: String, trim: true },
    displayName: { type: String, required: true, trim: true },
    initials: { type: String, trim: true, default: "" },
    colorId: { type: String, trim: true, default: "" },
    type: { type: String, enum: ["placeholder", "user"], default: "user" },
    hasLogin: { type: Boolean, default: true },
    isPlaceholder: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    canCook: { type: Boolean, default: true },
    dinnerActive: { type: Boolean, default: true },
    dinnerCanCook: { type: Boolean, default: true },
    claimedAt: { type: Date, default: null },
    passwordHash: { type: String, default: null },
    clerkId: { type: String, trim: true, default: null },
    resetPasswordToken: { type: String, default: null },
    resetPasswordExpires: { type: Date, default: null },
    // Legacy admin recovery — only populated for globalRole:"diod" accounts.
    // Never used for Clerk users. Never exposed in toSafeJSON().
    recoveryEmail: { type: String, lowercase: true, trim: true, default: null },
    role: { type: String, enum: ["owner", "member", "admin", "user"], default: "member" },
    householdId: { type: mongoose.Schema.Types.ObjectId, ref: "Household" },
    createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "KitchenUser", default: null },
    globalRole: { type: String, enum: ["diod", null], default: null },
    activeHouseholdId: { type: mongoose.Schema.Types.ObjectId, ref: "Household" },
    menuChoices: { type: mongoose.Schema.Types.Mixed, default: undefined },
    themeId: { type: String, trim: true, default: DEFAULT_THEME_ID },
    birthYear: { type: Number, default: null },
    ageVerified: { type: Boolean, default: false },
    ageVerifiedAt: { type: Date, default: null },
    consentAcceptedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

KitchenUserSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { email: { $exists: true } } }
);

KitchenUserSchema.index(
  { clerkId: 1 },
  { unique: true, partialFilterExpression: { clerkId: { $type: "string" } } }
);

KitchenUserSchema.methods.toSafeJSON = function toSafeJSON() {
  const isPlaceholder = this.isPlaceholder || this.type === "placeholder";
  const active = typeof this.active === "boolean" ? this.active : true;
  const canCook = typeof this.canCook === "boolean" ? this.canCook : !isPlaceholder;
  const dinnerActive = typeof this.dinnerActive === "boolean" ? this.dinnerActive : true;
  const dinnerCanCook = typeof this.dinnerCanCook === "boolean" ? this.dinnerCanCook : !isPlaceholder;
  return {
    id: this._id,
    username: this.username,
    email: this.email,
    firstName: this.firstName,
    lastName: this.lastName,
    displayName: this.displayName,
    initials: this.initials || "",
    colorId: this.colorId || "",
    type: this.type || (this.isPlaceholder ? "placeholder" : "user"),
    hasLogin: typeof this.hasLogin === "boolean" ? this.hasLogin : !this.isPlaceholder,
    isPlaceholder: this.isPlaceholder,
    active,
    canCook,
    dinnerActive,
    dinnerCanCook,
    claimedAt: this.claimedAt ?? null,
    clerkId: this.clerkId ?? null,
    role: this.role,
    householdId: this.householdId ?? null,
    createdByUserId: this.createdByUserId ?? null,
    globalRole: this.globalRole ?? null,
    activeHouseholdId: this.activeHouseholdId ?? null,
    themeId: normalizeThemeId(this.themeId),
    birthYear: this.birthYear ?? null,
    ageVerified: this.ageVerified ?? false,
    consentAcceptedAt: this.consentAcceptedAt ?? null
  };
};

export const KitchenUser = mongoose.model("KitchenUser", KitchenUserSchema);
