import mongoose from "mongoose";

const ShoppingItemSchema = new mongoose.Schema(
  {
    itemId: { type: mongoose.Schema.Types.ObjectId, default: () => new mongoose.Types.ObjectId() },
    ingredientId: { type: mongoose.Schema.Types.ObjectId, ref: "KitchenIngredient", default: null },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null },
    displayName: { type: String, required: true, trim: true },
    canonicalName: { type: String, required: true, index: true },
    quantity: { type: Number, default: null },
    unit: { type: String, default: null },
    occurrences: { type: Number, default: 1 },
    fromDishes: { type: [mongoose.Schema.Types.ObjectId], ref: "KitchenDish", default: [] },
    sources: { type: [{
      day: { type: String, trim: true, default: null },
      date: { type: Date, default: null },
      mealType: { type: String, default: null },
      role: { type: String, enum: ["principal", "acompanamiento", "extra"], default: null },
      dishId: { type: mongoose.Schema.Types.ObjectId, ref: "KitchenDish", default: null },
      dishName: { type: String, default: null },
      quantity: { amount: { type: Number, default: null }, unit: { type: String, default: null } }
    }], default: [] },
    source: { type: String, enum: ["plan", "manual"], default: null },
    status: { type: String, enum: ["pending", "purchased"], default: "pending" },
    purchasedBy: { type: mongoose.Schema.Types.ObjectId, ref: "KitchenUser", default: null },
    purchasedAt: { type: Date, default: null },
    storeId: { type: mongoose.Schema.Types.ObjectId, ref: "Store", default: null },
    purchaseSessionId: { type: mongoose.Schema.Types.ObjectId, ref: "PurchaseSession", default: null }
  },
  { _id: false }
);

const KitchenShoppingListSchema = new mongoose.Schema(
  {
    weekStart: { type: Date, required: true },
    householdId: { type: mongoose.Schema.Types.ObjectId, ref: "Household", index: true },
    pendingRebuild: { type: mongoose.Schema.Types.ObjectId, default: undefined },
    items: { type: [ShoppingItemSchema], default: [] }
  },
  { timestamps: true }
);

KitchenShoppingListSchema.index(
  { householdId: 1, weekStart: 1 },
  { unique: true, partialFilterExpression: { householdId: { $exists: true } } }
);

export const KitchenShoppingList = mongoose.model("KitchenShoppingList", KitchenShoppingListSchema);
