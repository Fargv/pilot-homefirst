import express from "express";
import mongoose from "mongoose";
import { Category } from "../models/Category.js";
import { KitchenIngredient } from "../models/KitchenIngredient.js";
import { requireAuth } from "../middleware.js";
import { getEffectiveHouseholdId, getOptionalHouseholdId, handleHouseholdError } from "../householdScope.js";
import {
  CATALOG_SCOPES,
  clearHiddenMasterForHousehold,
  hideMasterForHousehold,
  isDiodUser,
  resolveCatalogForHousehold
} from "../utils/catalogScopes.js";
import { slugifyCategory } from "../utils/categoryMatching.js";

const router = express.Router();

const DEFAULT_COLOR_BG = "#E8F1FF";
const DEFAULT_COLOR_TEXT = "#1D4ED8";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

router.get("/", requireAuth, async (req, res) => {
  try {
    const effectiveHouseholdId = getOptionalHouseholdId(req.user);
    const categories = await resolveCatalogForHousehold({
      Model: Category,
      householdId: effectiveHouseholdId,
      type: "category",
      masterFilter: { active: true },
      householdFilter: { active: true },
      overrideFilter: { active: true },
      sort: { order: 1, name: 1 }
    });

    return res.json({ ok: true, categories });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudieron cargar las categorías." });
  }
});

router.post("/", requireAuth, async (req, res) => {
  try {
    const { name, colorBg, colorText, scope, forRecipes } = req.body;
    if (!name) return res.status(400).json({ ok: false, error: "El nombre de la categoría es obligatorio." });

    const isDiod = isDiodUser(req.kitchenUser);
    const isMasterWrite = scope === CATALOG_SCOPES.MASTER;

    const effectiveHouseholdId = isMasterWrite ? getOptionalHouseholdId(req.user) : getEffectiveHouseholdId(req.user);

    if (isMasterWrite && !isDiod) {
      return res.status(403).json({ ok: false, error: "Solo DIOD puede crear categorías master." });
    }

    const trimmedName = String(name).trim();
    const slug = slugifyCategory(trimmedName);
    if (!slug) return res.status(400).json({ ok: false, error: "El nombre de la categoría no es válido." });

    const baseFilter = {
      $or: [{ slug: new RegExp(`^${escapeRegex(slug)}$`, "i") }, { name: new RegExp(`^${escapeRegex(trimmedName)}$`, "i") }],
      scope: isMasterWrite ? CATALOG_SCOPES.MASTER : CATALOG_SCOPES.HOUSEHOLD,
      isArchived: { $ne: true }
    };
    if (!isMasterWrite) baseFilter.householdId = effectiveHouseholdId;

    const existing = await Category.findOne(baseFilter);

    if (existing) return res.json({ ok: true, category: existing, created: false });

    const category = await Category.create({
      name: trimmedName,
      slug,
      colorBg: colorBg || DEFAULT_COLOR_BG,
      colorText: colorText || DEFAULT_COLOR_TEXT,
      forRecipes: typeof forRecipes === "boolean" ? forRecipes : true,
      scope: isMasterWrite ? CATALOG_SCOPES.MASTER : CATALOG_SCOPES.HOUSEHOLD,
      householdId: isMasterWrite ? undefined : effectiveHouseholdId
    });

    if (!isMasterWrite) {
      await clearHiddenMasterForHousehold({ householdId: effectiveHouseholdId, type: "category", masterId: category._id });
    }

    return res.status(201).json({ ok: true, category, created: true });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo crear la categoría." });
  }
});

router.put("/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, colorBg, colorText, active, forRecipes } = req.body;
    if (!name) return res.status(400).json({ ok: false, error: "El nombre de la categoría es obligatorio." });

    getOptionalHouseholdId(req.user);
    const isDiod = isDiodUser(req.kitchenUser);
    const trimmedName = String(name).trim();
    const slug = slugifyCategory(trimmedName);

    const target = await Category.findById(id);
    if (!target || target.isArchived) {
      return res.status(404).json({ ok: false, error: "Categoría no encontrada." });
    }

    const nextData = {
      name: trimmedName,
      slug,
      colorBg: colorBg || DEFAULT_COLOR_BG,
      colorText: colorText || DEFAULT_COLOR_TEXT,
      active: typeof active === "boolean" ? active : target.active,
      forRecipes: typeof forRecipes === "boolean" ? forRecipes : target.forRecipes
    };

    if (target.scope === CATALOG_SCOPES.MASTER) {
      if (isDiod) {
        Object.assign(target, nextData);
        await target.save();
        return res.json({ ok: true, category: target });
      }

      const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
      const category = await Category.findOneAndUpdate(
        {
          householdId: effectiveHouseholdId,
          scope: CATALOG_SCOPES.OVERRIDE,
          masterId: target._id
        },
        {
          ...nextData,
          householdId: effectiveHouseholdId,
          masterId: target._id,
          scope: CATALOG_SCOPES.OVERRIDE,
          isArchived: false
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
      );

      await clearHiddenMasterForHousehold({ householdId: effectiveHouseholdId, type: "category", masterId: target._id });

      const categoryIdFilter = mongoose.isValidObjectId(target._id)
        ? { $in: [target._id, String(target._id)] }
        : target._id;

      const householdCascade = await KitchenIngredient.updateMany(
        {
          householdId: effectiveHouseholdId,
          scope: { $in: [CATALOG_SCOPES.HOUSEHOLD, CATALOG_SCOPES.OVERRIDE] },
          categoryId: categoryIdFilter
        },
        { $set: { categoryId: category._id } }
      );

      const masterIngredients = await KitchenIngredient.find(
        {
          scope: CATALOG_SCOPES.MASTER,
          isArchived: { $ne: true },
          categoryId: categoryIdFilter
        },
        { _id: 1, name: 1, canonicalName: 1, active: 1 }
      ).lean();

      let masterOverrideCascade = { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
      if (masterIngredients.length > 0) {
        const ops = masterIngredients.map((ingredient) => ({
          updateOne: {
            filter: {
              householdId: effectiveHouseholdId,
              scope: CATALOG_SCOPES.OVERRIDE,
              masterId: ingredient._id
            },
            update: {
              $set: {
                categoryId: category._id,
                active: ingredient.active,
                isArchived: false
              },
              $setOnInsert: {
                householdId: effectiveHouseholdId,
                scope: CATALOG_SCOPES.OVERRIDE,
                masterId: ingredient._id,
                name: ingredient.name,
                canonicalName: ingredient.canonicalName
              }
            },
            upsert: true
          }
        }));
        const bulk = await KitchenIngredient.bulkWrite(ops, { ordered: false });
        masterOverrideCascade = {
          matchedCount: Number(bulk.matchedCount || 0),
          modifiedCount: Number(bulk.modifiedCount || 0),
          upsertedCount: Number(bulk.upsertedCount || 0)
        };
      }

      const verification = {
        remainingMasterRefs: await KitchenIngredient.countDocuments({
          householdId: effectiveHouseholdId,
          scope: { $in: [CATALOG_SCOPES.HOUSEHOLD, CATALOG_SCOPES.OVERRIDE] },
          categoryId: categoryIdFilter
        }),
        reassignedToOverride: await KitchenIngredient.countDocuments({
          householdId: effectiveHouseholdId,
          scope: { $in: [CATALOG_SCOPES.HOUSEHOLD, CATALOG_SCOPES.OVERRIDE] },
          categoryId: category._id
        })
      };

      if (process.env.NODE_ENV !== "production") {
        console.info("[categories.override-cascade]", {
          householdId: String(effectiveHouseholdId),
          masterCategoryId: String(target._id),
          overrideCategoryId: String(category._id),
          householdCascade: {
            matchedCount: Number(householdCascade.matchedCount || 0),
            modifiedCount: Number(householdCascade.modifiedCount || 0)
          },
          masterOverrideCascade,
          verification
        });
      }

      return res.json({
        ok: true,
        category,
        overridden: true,
        cascade: {
          householdCascade: {
            matchedCount: Number(householdCascade.matchedCount || 0),
            modifiedCount: Number(householdCascade.modifiedCount || 0)
          },
          masterOverrideCascade,
          verification
        }
      });
    }

    if (!target.householdId || String(target.householdId) !== String(getEffectiveHouseholdId(req.user))) {
      return res.status(403).json({ ok: false, error: "No tienes permisos para modificar esta categoría." });
    }

    Object.assign(target, nextData);
    await target.save();

    return res.json({ ok: true, category: target });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo actualizar la categoría." });
  }
});

router.delete("/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    getOptionalHouseholdId(req.user);
    const isDiod = isDiodUser(req.kitchenUser);
    const target = await Category.findById(id);

    if (!target || target.isArchived) {
      return res.status(404).json({ ok: false, error: "Categoría no encontrada." });
    }

    if (target.scope === CATALOG_SCOPES.MASTER) {
      if (isDiod) {
        target.isArchived = true;
        await target.save();
      } else {
        await hideMasterForHousehold({ householdId: getEffectiveHouseholdId(req.user), type: "category", masterId: target._id });
      }
      return res.json({ ok: true });
    }

    if (!target.householdId || String(target.householdId) !== String(getEffectiveHouseholdId(req.user))) {
      return res.status(403).json({ ok: false, error: "No tienes permisos para eliminar esta categoría." });
    }

    target.isArchived = true;
    await target.save();
    return res.json({ ok: true });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo eliminar la categoría." });
  }
});

export default router;
