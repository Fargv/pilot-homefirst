import { priceTable, publicPack } from "../utils/catalogDisplay.js";
import { useNavigate } from "react-router-dom";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { countUp, glowPulse } from "../motion.js";

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
      strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}
import PageHeader from "../components/PageHeader.jsx";
import { apiRequest, createCheckoutSession } from "../api.js";
import { catalogQuery, createSyncedApi, fetchCached } from "../queryClient.js";

// Pack installs add dishes and spend bites — invalidate both areas
const apiSync = createSyncedApi([["catalog"], ["kitchen", "dishes"], ["user"]]);

const STRIPE_ENABLED = import.meta.env.VITE_STRIPE_ENABLED === "true";
const IS_DEV = import.meta.env.DEV;
import KitchenLayout from "../Layout.jsx";
import { useAuth } from "../auth.jsx";
import { canUseDietRandomization } from "../subscription.js";
import { useSubscriptionsEnabled } from "../monetization.jsx";
import { resolvePackCoverImageUrl } from "../utils/packImages.js";
import BitesIcon from "../components/BitesIcon.jsx";
import { useOnboarding } from "../contexts/OnboardingContext.jsx";
import { emitOnboardingEvent, ONBOARDING_EVENTS } from "../components/tour/guidedOnboardingEvents.js";
import { useWeeklyChallenge } from "../contexts/WeeklyChallengeContext.jsx";
import { CatalogPageSkeleton } from "../components/ScreenSkeletons.jsx";

// ─── Robot definitions ────────────────────────────────────────────────────────

const ROBOT_OPTIONS = [
  { id: "thermomix", label: "Thermomix", subtitle: "TM6 / TM5", emoji: "🌡️" },
  { id: "monsieur", label: "Monsieur Cuisine", subtitle: "Smart / Connect", emoji: "👨‍🍳" },
  { id: "mambo", label: "Mambo Cecotec", subtitle: "Robot de cocina", emoji: "🤖" },
  { id: "moulinex", label: "Moulinex", subtitle: "ClickChef / Companion", emoji: "🍲" },
  { id: "taurus", label: "Taurus Mycook", subtitle: "Touch / Pro", emoji: "⚙️" }
];

const ROBOT_LABEL = Object.fromEntries(ROBOT_OPTIONS.map((r) => [r.id, r.label]));

function getRobotLabel(robotId) {
  return ROBOT_LABEL[robotId] || robotId;
}

function getLastRobot() {
  try { return localStorage.getItem("catalog_last_robot") || null; } catch { return null; }
}

function saveLastRobot(robotId) {
  try { localStorage.setItem("catalog_last_robot", robotId); } catch {}
}

// ─── Robot selector modal ─────────────────────────────────────────────────────

function RobotSelectorModal({ pack, onConfirm, onClose }) {
  const [selected, setSelected] = useState(getLastRobot);
  const [error, setError] = useState("");
  const supported = pack.supportedRobots?.length ? pack.supportedRobots : ROBOT_OPTIONS.map((r) => r.id);
  const availableRobots = ROBOT_OPTIONS.filter((r) => supported.includes(r.id));

  const handleConfirm = () => {
    if (!selected) { setError("Elige tu robot de cocina para continuar."); return; }
    saveLastRobot(selected);
    onConfirm(selected);
  };

  return (
    <div className="kitchen-modal-overlay" onClick={onClose}>
      <div className="kitchen-modal robot-selector-modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="kitchen-modal-close" onClick={onClose} aria-label="Cerrar"><CloseIcon /></button>
        <h2 className="robot-selector-title">¿Cuál es tu robot de cocina?</h2>
        <p className="robot-selector-subtitle">
          Las instrucciones se adaptarán a tu robot. Podrás cambiar el pack después desinstalándolo.
        </p>

        <div className="robot-selector-options">
          {availableRobots.map((robot) => (
            <button
              key={robot.id}
              type="button"
              className={`robot-selector-option${selected === robot.id ? " is-selected" : ""}`}
              onClick={() => { setSelected(robot.id); setError(""); }}
            >
              <span className="robot-selector-emoji">{robot.emoji}</span>
              <span className="robot-selector-name">{robot.label}</span>
              <span className="robot-selector-sub">{robot.subtitle}</span>
              {selected === robot.id && (
                <span className="robot-selector-check" aria-hidden="true">
                  <CheckIcon />
                </span>
              )}
            </button>
          ))}
        </div>

        {error && <p className="robot-selector-error" role="alert">{error}</p>}

        <div className="robot-selector-actions">
          <button type="button" className="kitchen-btn primary" onClick={handleConfirm}>
            Instalar para {selected ? getRobotLabel(selected) : "mi robot"}
          </button>
          <button type="button" className="kitchen-btn" onClick={onClose}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}

const TABS = [
  { id: "all", label: "Todos" },
  { id: "included", label: "En mi plan" },
  { id: "diet", label: "Dieta" },
  { id: "new", label: "Nuevos" },
  { id: "healthy", label: "Saludables" },
  { id: "quick", label: "Rápidos" },
  { id: "special", label: "Especiales" }
];

const HEALTHY_TAGS = ["saludable", "healthy", "ligero", "light", "vegano", "vegetariano"];
const QUICK_TAGS = ["rápido", "quick", "fácil", "easy", "15min", "30min"];
const SPECIAL_TAGS = ["especial", "special", "festivo", "gourmet"];

function isNew(pack) {
  if (!pack.releaseDate) return false;
  const release = new Date(pack.releaseDate);
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 30);
  return release >= cutoff;
}

function getFreeUntilDaysLeft(isFreeUntil) {
  if (!isFreeUntil) return null;
  const diff = new Date(isFreeUntil) - new Date();
  if (diff <= 0) return null;
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function matchesTab(pack, tab) {
  if (tab === "all") return true;
  if (tab === "included") return pack.entitlement?.includedInPlan;
  if (tab === "diet") return Boolean(pack.isDietPack);
  if (tab === "new") return isNew(pack);
  const tags = (pack.tags || []).map((t) => t.toLowerCase());
  if (tab === "healthy") return tags.some((t) => HEALTHY_TAGS.includes(t));
  if (tab === "quick") return tags.some((t) => QUICK_TAGS.includes(t));
  if (tab === "special") return tags.some((t) => SPECIAL_TAGS.includes(t));
  return true;
}

function matchesSearch(pack, search) {
  if (!search) return true;
  const q = search.toLowerCase();
  if (
    (pack.title || "").toLowerCase().includes(q) ||
    (pack.subtitle || "").toLowerCase().includes(q) ||
    (pack.description || "").toLowerCase().includes(q) ||
    (pack.dietLabel || "").toLowerCase().includes(q)
  ) return true;
  return Array.isArray(pack.dishPreview) && pack.dishPreview.some(
    (d) => (d.name || "").toLowerCase().includes(q) || (d.teaser || "").toLowerCase().includes(q)
  );
}

const PRICE_FILTERS = [
  { id: "all", label: "Todos" },
  { id: "free", label: "Gratis" },
  { id: "bites", label: "Con Bites" },
  { id: "paid", label: "De pago" },
];

function matchesPriceFilter(pack, priceFilter) {
  if (priceFilter === "all") return true;
  const ent = pack.entitlement || {};
  if (priceFilter === "free") {
    return ent.isFree || ent.includedInPlan || getFreeUntilDaysLeft(ent.isFreeUntil) !== null;
  }
  if (priceFilter === "bites") {
    return Number(ent.bitesCost || 0) > 0 && (ent.canUnlockWithBites || ent.needsBitesPurchase);
  }
  if (priceFilter === "paid") {
    return ent.canPayDirect && !ent.isFree && !ent.includedInPlan;
  }
  return true;
}

function PackIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" style={{ width: 40, height: 40 }}>
      <rect x="3" y="3" width="18" height="18" rx="4" fill="var(--color-primary, #6366f1)" opacity="0.12" />
      <path d="M8 9h8M8 12h5M8 15h6" stroke="var(--color-primary, #6366f1)" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function StarIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" style={{ width: 14, height: 14, flexShrink: 0 }}>
      <path d="M8 1l1.85 3.74L14 5.5l-3 2.92.71 4.13L8 10.5l-3.71 1.95.71-4.13L2 5.5l4.15-.76L8 1z" fill="currentColor" />
    </svg>
  );
}

// ─── Bites Wallet Panel ───────────────────────────────────────────────────────

function CatalogBitesWallet({ wallet, plan, bitesConfig, onBuyBites }) {
  const totalBites = wallet?.totalBites ?? 0;
  const countRef = useRef(null);
  const prevBitesRef = useRef(totalBites);

  useEffect(() => {
    const prev = prevBitesRef.current;
    prevBitesRef.current = totalBites;
    if (prev === totalBites || !countRef.current) return;
    countUp(countRef.current, { from: prev, to: totalBites });
    if (totalBites > prev) glowPulse(countRef.current.parentElement);
  }, [totalBites]);

  if (!wallet) return null;

  const { freeBitesBalance = 0, purchasedBitesBalance = 0, daysUntilNextGrant = null } = wallet;
  const monthlyGrant = bitesConfig?.monthlyGrant ?? 0;

  const breakdownParts = [];
  if (freeBitesBalance > 0) breakdownParts.push(`${freeBitesBalance} incluidos en tu plan`);
  if (purchasedBitesBalance > 0) breakdownParts.push(`${purchasedBitesBalance} comprados`);

  return (
    <div className="catalog-bites-wallet" data-tour-id="catalog-wallet">
      <div className="catalog-bites-wallet-top">
        <span className="catalog-bites-wallet-eyebrow">Bites disponibles</span>
      </div>

      <div className="catalog-bites-wallet-hero">
        <BitesIcon size={36} color="#4338ca" decorative />
        <span className="catalog-bites-wallet-hero-count" ref={countRef}>{totalBites}</span>
      </div>

      <div className="catalog-bites-wallet-meta">
        {breakdownParts.length > 0 && (
          <span className="catalog-bites-wallet-breakdown">{breakdownParts.join(" · ")}</span>
        )}
        {daysUntilNextGrant !== null && monthlyGrant > 0 && (
          <span className="catalog-bites-wallet-recharge">
            Próxima recarga en {daysUntilNextGrant} {daysUntilNextGrant === 1 ? "día" : "días"}
          </span>
        )}
      </div>

      <button
        type="button"
        className="catalog-bites-buy-cta"
        onClick={onBuyBites}
      >
        <BitesIcon size={14} color="#fff" decorative />
        Comprar Bites
      </button>
    </div>
  );
}

// ─── Bites Store ─────────────────────────────────────────────────────────────

function CatalogBitesStore({ bundles, onClose, onBuyBundle }) {
  return (
    <div className="kitchen-modal-overlay" onClick={onClose}>
      <div className="kitchen-modal catalog-bites-store-modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="kitchen-modal-close" onClick={onClose} aria-label="Cerrar"><CloseIcon /></button>
        <h2 className="catalog-bites-store-title">
          <BitesIcon size={20} /> Comprar Bites
        </h2>
        <p className="catalog-bites-store-subtitle">
          Los Bites comprados no caducan.
        </p>

        <div className="catalog-bites-bundles-grid">
          {(bundles || []).length ? (bundles || []).map((bundle) => (
            <div
              key={String(bundle._id || bundle.id || bundle.name)}
              className={`catalog-bites-bundle ${bundle.highlighted ? "highlighted" : ""}`}
            >
              {bundle.badge && (
                <span className="catalog-bites-bundle-badge">{bundle.badge}</span>
              )}
              <div className="catalog-bites-bundle-name">{bundle.name}</div>
              <div className="catalog-bites-bundle-amount">
                <BitesIcon size={18} /> {bundle.bitesAmount} Bites
              </div>
              <div className="catalog-bites-bundle-price">
                {Number(bundle.price).toFixed(2).replace(".", ",")} €
              </div>
              <div className="catalog-bites-bundle-per">
                {Number(bundle.bitesAmount) > 0 ? `${(bundle.price / bundle.bitesAmount * 100).toFixed(2).replace(".", ",")} €/100 Bites` : "Precio por Bite no disponible"}
              </div>
              <button
                type="button"
                className={`kitchen-btn catalog-bites-bundle-btn ${bundle.highlighted ? "primary" : ""}`}
                onClick={() => onBuyBundle(bundle)}
              >
                Comprar
              </button>
            </div>
          )) : (
            <div className="catalog-bites-store-empty">Ahora mismo no hay recargas disponibles.</div>
          )}
        </div>

        <p className="catalog-bites-store-note">
          La pasarela de pago todavía no está conectada.
        </p>
      </div>
    </div>
  );
}

// ─── Insufficient Bites modal ─────────────────────────────────────────────────

function InsufficientBitesModal({ pack, onClose, onBuyBites, onPayDirect }) {
  const bitesCost = Number(pack?.bitesCost ?? pack?.entitlement?.bitesCost ?? 0);
  const canPayDirect = Boolean(pack?.entitlement?.canPayDirect) && Number(pack?.entitlement?.priceBasic || pack?.priceBasic || 0) > 0;
  const directPrice = pack?.entitlement?.priceBasic || pack?.priceBasic;
  return (
    <div className="kitchen-modal-overlay" onClick={onClose}>
      <div className="kitchen-modal catalog-purchase-modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="kitchen-modal-close" onClick={onClose} aria-label="Cerrar"><CloseIcon /></button>
        <div className="catalog-purchase-modal-icon"><PackIcon /></div>
        <h2 className="catalog-purchase-modal-title">No tienes Bites suficientes</h2>
        <p className="catalog-purchase-modal-text">
          Este pack cuesta <strong><BitesIcon size={15} decorative /> {bitesCost} {bitesCost === 1 ? "Bite" : "Bites"}</strong>.
          Consigue más Bites para desbloquearlo.
        </p>
        {pack?.title && (
          <p className="catalog-purchase-modal-pack">Pack: <strong>{pack.title}</strong></p>
        )}
        <div className="catalog-purchase-modal-actions">
          <button type="button" className="kitchen-btn primary" onClick={onBuyBites}>
            <BitesIcon size={15} decorative /> Comprar Bites
          </button>
          {canPayDirect ? (
            <button type="button" className="kitchen-btn" onClick={() => onPayDirect(pack)}>
              Compra directa por {formatPrice(directPrice)}
            </button>
          ) : null}
          <button type="button" className="kitchen-btn" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}

// ─── Entitlement badge ────────────────────────────────────────────────────────

function EntitlementBadge({ entitlement }) {
  if (entitlement.installed) {
    return <span className="catalog-badge catalog-badge-installed">Ya instalado</span>;
  }
  if (entitlement.owned) {
    return <span className="catalog-badge catalog-badge-owned">En tu biblioteca</span>;
  }
  const daysLeft = getFreeUntilDaysLeft(entitlement.isFreeUntil);
  if (daysLeft !== null) {
    return <span className="catalog-badge catalog-badge-free-until">Gratis · {daysLeft}d</span>;
  }
  if (entitlement.isFree) {
    return <span className="catalog-badge catalog-badge-free">Gratis</span>;
  }
  if (entitlement.includedInPlan) {
    return <span className="catalog-badge catalog-badge-included">Incluido en tu plan</span>;
  }
  if (entitlement.canUnlockWithBites || entitlement.needsBitesPurchase || entitlement.requiresPurchase) {
    const cost = Number(entitlement.bitesCost || 0);
    const priceLine = getPackPriceLine(entitlement);
    return (
      <span className="catalog-badge catalog-badge-bites">
        {cost > 0 ? <BitesIcon size={12} decorative /> : null} {priceLine || formatPrice(entitlement.priceBasic)}
      </span>
    );
  }
  return <span className="catalog-badge catalog-badge-price">{formatPrice(entitlement.priceBasic)}</span>;
}

function formatPrice(price) {
  if (!price || price <= 0) return "Gratis";
  return `${Number(price).toFixed(2).replace(".", ",")} €`;
}

function getPackPriceLine(entitlement = {}) {
  const bitesCost = Number(entitlement.bitesCost || 0);
  const directPrice = Number(entitlement.priceBasic || 0);
  const canRedeemWithBites = bitesCost > 0 && entitlement.canUnlockWithBites;
  const hasBites = bitesCost > 0 && (canRedeemWithBites || entitlement.needsBitesPurchase || !entitlement.canPayDirect);
  const hasDirect = directPrice > 0 && entitlement.canPayDirect;
  if (canRedeemWithBites) return `${bitesCost} ${bitesCost === 1 ? "Bite" : "Bites"}`;
  if (hasBites && hasDirect) return `${bitesCost} ${bitesCost === 1 ? "Bite" : "Bites"} · compra directa por ${formatPrice(directPrice)}`;
  if (hasBites) return `${bitesCost} ${bitesCost === 1 ? "Bite" : "Bites"}`;
  if (hasDirect) return formatPrice(directPrice);
  return "";
}

function PackPriceLine({ entitlement }) {
  const bitesCost = Number(entitlement?.bitesCost || 0);
  const directPrice = Number(entitlement?.priceBasic || 0);
  const canRedeemWithBites = bitesCost > 0 && entitlement?.canUnlockWithBites;
  const hasBites = bitesCost > 0 && (canRedeemWithBites || entitlement?.needsBitesPurchase || !entitlement?.canPayDirect);
  const hasDirect = directPrice > 0 && entitlement?.canPayDirect;
  if (canRedeemWithBites) return <><BitesIcon size={13} decorative /> {bitesCost} {bitesCost === 1 ? "Bite" : "Bites"}</>;
  if (hasBites && hasDirect) {
    return <><BitesIcon size={13} decorative /> {bitesCost} {bitesCost === 1 ? "Bite" : "Bites"} · compra directa por {formatPrice(directPrice)}</>;
  }
  if (hasBites) return <><BitesIcon size={13} decorative /> {bitesCost} {bitesCost === 1 ? "Bite" : "Bites"}</>;
  if (hasDirect) return <>{formatPrice(directPrice)}</>;
  return null;
}

// ─── Pack card ────────────────────────────────────────────────────────────────

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" style={{ width: 14, height: 14, flexShrink: 0 }}>
      <path d="M2.5 8l4 4 7-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

// Category gradient for packs without a cover image (no icon overlay)
const PACK_GRADIENTS = [
  { match: ["mexican", "internacional", "international", "asiatic", "asiátic", "italian"], gradient: "linear-gradient(135deg, #fef3c7, #fde68a)" },
  { match: ["fitness", "dieta", "diet", "saludable", "healthy", "ligero", "light", "vegano", "vegetariano", "keto"], gradient: "linear-gradient(135deg, #d1fae5, #a7f3d0)" },
  { match: ["carne", "bbq", "barbacoa", "parrilla", "grill"], gradient: "linear-gradient(135deg, #fed7aa, #fdba74)" },
  { match: ["especial", "special", "festivo", "festividad", "navidad", "gourmet"], gradient: "linear-gradient(135deg, #fee2e2, #fecaca)" },
  { match: ["español", "espanol", "tapas", "tradicional"], gradient: "linear-gradient(135deg, #e0e7ff, #c7d2fe)" }
];
const DEFAULT_PACK_GRADIENT = "linear-gradient(135deg, #f3f4f6, #e5e7eb)";

function getPackGradient(pack) {
  const haystack = [
    ...(Array.isArray(pack.tags) ? pack.tags : []),
    pack.dietLabel || "",
    pack.isDietPack ? "dieta" : "",
    pack.title || ""
  ].join(" ").toLowerCase();
  for (const entry of PACK_GRADIENTS) {
    if (entry.match.some((keyword) => haystack.includes(keyword))) return entry.gradient;
  }
  return DEFAULT_PACK_GRADIENT;
}

// Short price label for the image chip ("300 Bites", "Gratis", "4,99 €")
function getPackChipLabel(entitlement = {}) {
  if (entitlement.installed || entitlement.owned) return "";
  const daysLeft = getFreeUntilDaysLeft(entitlement.isFreeUntil);
  if (daysLeft !== null) return `Gratis ${daysLeft}d`;
  if (entitlement.isFree || entitlement.includedInPlan) return "Gratis";
  const bitesCost = Number(entitlement.bitesCost || 0);
  if (bitesCost > 0) return `${bitesCost} ${bitesCost === 1 ? "Bite" : "Bites"}`;
  const direct = Number(entitlement.priceBasic || 0);
  if (direct > 0) return formatPrice(direct);
  return "";
}

function PackCard({ pack, onAction, onBuyBites, onOpenDetail, animIndex = 0 }) {
  const { entitlement } = pack;
  const [loading, setLoading] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const coverUrl = resolvePackCoverImageUrl(pack.coverImage);

  useEffect(() => {
    setCoverFailed(false);
  }, [coverUrl]);

  const handleAction = async (paymentMethod) => {
    if (loading) return;
    setLoading(true);
    try {
      await onAction(pack, paymentMethod);
    } finally {
      setLoading(false);
    }
  };

  const bitesCost = Number(entitlement.bitesCost || 0);
  const hasBitesPrice = bitesCost > 0;
  const canShowDirect = Number(entitlement.priceBasic || 0) > 0;
  const showImage = Boolean(coverUrl && !coverFailed);
  const chipLabel = getPackChipLabel(entitlement);
  const statusBadge = entitlement.installed
    ? { className: "is-installed", label: "✓ Instalado" }
    : entitlement.owned
      ? { className: "is-owned", label: "En biblioteca" }
      : null;

  // Primary CTA per state; the full action set lives in the detail modal
  let cta;
  if (entitlement.installed) {
    cta = { label: "Ya instalado", className: "is-installed", disabled: true };
  } else if (entitlement.owned || entitlement.isFree || entitlement.canClaimWithPlan) {
    cta = {
      label: loading ? "Procesando..." : entitlement.isFree ? "Instalar gratis" : "Instalar",
      className: entitlement.owned ? "is-owned" : "is-primary",
      onClick: () => handleAction("install")
    };
  } else if (entitlement.canUnlockWithBites) {
    cta = {
      label: loading ? "Procesando..." : `Canjear ${bitesCost} ${bitesCost === 1 ? "Bite" : "Bites"}`,
      className: "is-primary",
      onClick: () => handleAction("bites")
    };
  } else if (canShowDirect) {
    cta = {
      label: loading ? "..." : `Pagar ${formatPrice(entitlement.priceBasic)}`,
      className: "is-primary",
      onClick: () => handleAction("direct")
    };
  } else if (hasBitesPrice) {
    cta = { label: "Comprar Bites", className: "is-primary", onClick: () => onBuyBites(pack) };
  } else {
    cta = { label: "Ver detalles", className: "is-owned", onClick: () => onOpenDetail(pack) };
  }

  return (
    <article
      className="pk2-card hf-anim-rise"
      style={{ "--hf-anim-i": animIndex }}
      onClick={() => onOpenDetail(pack)}
    >
      <div
        className="pk2-cover"
        style={showImage ? undefined : { background: getPackGradient(pack) }}
      >
        {showImage ? (
          <img
            src={coverUrl}
            alt={pack.title}
            className="pk2-cover-img"
            loading="lazy"
            onError={() => setCoverFailed(true)}
          />
        ) : null}
        {pack.featured ? (
          <span className="pk2-badge pk2-badge-featured">⭐ Destacado</span>
        ) : null}
        {statusBadge ? (
          <span className={`pk2-badge pk2-badge-status ${statusBadge.className}`}>{statusBadge.label}</span>
        ) : null}
        {chipLabel ? <span className="pk2-price-chip">{chipLabel}</span> : null}
      </div>

      <div className="pk2-body">
        <h3 className="pk2-title">{pack.title}</h3>
        <p className="pk2-count">{pack.dishCount} platos incluidos</p>
        {Array.isArray(pack.tags) && pack.tags.length > 0 ? (
          <div className="pk2-tags">
            {pack.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="pk2-tag">{tag}</span>
            ))}
          </div>
        ) : null}
        <div className="pk2-cta-row" onClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            className={`pk2-cta ${cta.className}`}
            onClick={cta.onClick}
            disabled={Boolean(cta.disabled) || loading}
          >
            {cta.label}
          </button>
          <button
            type="button"
            className="pk2-more"
            onClick={() => onOpenDetail(pack)}
            aria-label={`Ver detalles de ${pack.title}`}
            title="Ver detalles"
          >
            ›
          </button>
        </div>
      </div>
    </article>
  );
}

// ─── Pack detail modal ────────────────────────────────────────────────────────

function PackDetailModal({ pack, closing, onClose, onAction, onBuyBites, onUninstall }) {
  const { entitlement } = pack;
  const [loading, setLoading] = useState(false);
  const [uninstalling, setUninstalling] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const coverUrl = resolvePackCoverImageUrl(pack.coverImage);
  const showImage = Boolean(coverUrl && !coverFailed);
  const chipLabel = getPackChipLabel(entitlement);
  const bitesCost = Number(entitlement.bitesCost || 0);
  const hasBitesPrice = bitesCost > 0;
  const canShowDirect = Number(entitlement.priceBasic || 0) > 0;
  const previewDishes = Array.isArray(pack.dishPreview) ? pack.dishPreview : [];
  const remainingDishes = Math.max(0, Number(pack.dishCount || 0) - previewDishes.length);
  const freeDaysLeft = getFreeUntilDaysLeft(entitlement.isFreeUntil);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleAction = async (paymentMethod) => {
    if (loading) return;
    setLoading(true);
    try {
      await onAction(pack, paymentMethod);
    } finally {
      setLoading(false);
    }
  };

  const handleUninstall = async () => {
    if (uninstalling || loading) return;
    if (!window.confirm(`¿Desinstalar "${pack.title}"? Se eliminarán sus platos de tu biblioteca. Podrás reinstalarlo gratis en el futuro.`)) return;
    setUninstalling(true);
    try {
      await onUninstall(pack);
    } finally {
      setUninstalling(false);
    }
  };

  return (
    <div
      className={`pk2-modal-overlay ${closing ? "is-closing" : ""}`}
      role="presentation"
      onClick={onClose}
    >
      <div
        className="pk2-modal"
        role="dialog"
        aria-modal="true"
        aria-label={pack.title}
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="pk2-modal-cover"
          style={showImage ? undefined : { background: getPackGradient(pack) }}
        >
          {showImage ? (
            <img
              src={coverUrl}
              alt={pack.title}
              className="pk2-cover-img"
              onError={() => setCoverFailed(true)}
            />
          ) : null}
          <button type="button" className="pk2-modal-close" onClick={onClose} aria-label="Cerrar"><CloseIcon /></button>
          {chipLabel ? <span className="pk2-modal-price">{chipLabel}</span> : null}
        </div>

        <div className="pk2-modal-body">
          <h2 className="pk2-modal-title">{pack.title}</h2>
          {pack.reference && !entitlement.isFree && !entitlement.owned && !entitlement.includedInPlan ?
            <p>Recarga de {pack.entitlement?.bitesCost ?? pack.bitesCost} Bites: {formatPrice(pack.reference / 100)}. El precio de compra directa puede ser distinto.</p> : null}
          <small>Información culinaria. Revisa los ingredientes y las posibles trazas.</small>
          {pack.subtitle ? <p className="pk2-modal-subtitle">{pack.subtitle}</p> : null}
          {pack.description ? <p className="pk2-modal-desc">{pack.description}</p> : null}

          {previewDishes.length > 0 ? (
            <div className="pk2-modal-section">
              <span className="pk2-modal-label">Platos incluidos</span>
              <div className="pk2-modal-dishes">
                {previewDishes.map((dish, index) => (
                  <div key={index} className="pk2-modal-dish">
                    {dish.name}
                    {dish.teaser ? <span className="pk2-modal-dish-teaser"> — {dish.teaser}</span> : null}
                  </div>
                ))}
                {remainingDishes > 0 ? (
                  <div className="pk2-modal-dish is-more">
                    +{remainingDishes} platos más · {pack.dishCount} en total
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {Array.isArray(pack.tags) && pack.tags.length > 0 ? (
            <div className="pk2-modal-section">
              <span className="pk2-modal-label">Etiquetas</span>
              <div className="pk2-tags">
                {pack.tags.map((tag) => (
                  <span key={tag} className="pk2-tag">{tag}</span>
                ))}
              </div>
            </div>
          ) : null}

          {pack.isRobotPack && Array.isArray(pack.supportedRobots) && pack.supportedRobots.length > 0 ? (
            <div className="pk2-modal-section">
              <span className="pk2-modal-label">Robots compatibles</span>
              <div className="pk2-modal-robots">
                {ROBOT_OPTIONS.filter((r) => pack.supportedRobots.includes(r.id)).map((r) => (
                  <span key={r.id} className="pk2-robot-chip">
                    {r.emoji} {r.label}
                  </span>
                ))}
              </div>
              <p className="pk2-modal-robot-note">
                Los pasos se adaptan automáticamente a tu robot al instalar.
              </p>
            </div>
          ) : null}

          {freeDaysLeft !== null ? (
            <p className="pk2-modal-free-countdown">
              ⏳ Gratis todavía {freeDaysLeft} {freeDaysLeft === 1 ? "día" : "días"} más
            </p>
          ) : null}

          {(() => {
            if (entitlement.installed) {
              return (
                <>
                  <button type="button" className="pk2-modal-cta is-installed" disabled>
                    <CheckIcon /> Ya instalado
                  </button>
                  <button
                    type="button"
                    className="pk2-modal-uninstall"
                    onClick={handleUninstall}
                    disabled={uninstalling}
                  >
                    {uninstalling ? "Desinstalando..." : "Desinstalar pack"}
                  </button>
                </>
              );
            }
            if (entitlement.owned || entitlement.isFree || entitlement.canClaimWithPlan) {
              return (
                <button
                  type="button"
                  className={`pk2-modal-cta ${entitlement.owned ? "is-owned" : "is-primary"}`}
                  onClick={() => handleAction("install")}
                  disabled={loading}
                >
                  {loading ? "Procesando..." : entitlement.isFree ? "Instalar gratis" : "Instalar"}
                </button>
              );
            }
            if (entitlement.canUnlockWithBites) {
              return (
                <button
                  type="button"
                  className="pk2-modal-cta is-primary"
                  onClick={() => handleAction("bites")}
                  disabled={loading}
                >
                  {loading ? "Procesando..." : <><BitesIcon size={15} decorative /> Canjear {bitesCost} {bitesCost === 1 ? "Bite" : "Bites"}</>}
                </button>
              );
            }
            return (
              <>
                {canShowDirect ? (
                  <button
                    type="button"
                    className="pk2-modal-cta is-primary"
                    onClick={() => handleAction("direct")}
                    disabled={loading}
                  >
                    {loading ? "..." : `Pagar ${formatPrice(entitlement.priceBasic)}`}
                  </button>
                ) : null}
                {hasBitesPrice ? (
                  <button
                    type="button"
                    className={`pk2-modal-cta ${canShowDirect ? "is-owned" : "is-primary"}`}
                    onClick={() => onBuyBites(pack)}
                    disabled={loading}
                  >
                    <BitesIcon size={15} decorative /> Comprar Bites
                  </button>
                ) : null}
              </>
            );
          })()}

          {IS_DEV && (entitlement.isPaid || entitlement.stripePriceId) && (
            <details style={{ marginTop: 12, fontSize: 11, color: "var(--text-muted)", borderTop: "1px dashed var(--border-soft)", paddingTop: 6 }}>
              <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--hf-brand-darker)" }}>💳 DEV: payment config</summary>
              <div style={{ marginTop: 4, display: "grid", gap: 2 }}>
                <div>isPaid: <strong>{String(entitlement.isPaid)}</strong></div>
                <div>paymentMode: <strong>{entitlement.paymentMode || "none"}</strong></div>
                <div>stripePriceId: <strong>{entitlement.stripePriceId ? "✓ set" : "✗ missing"}</strong></div>
                <div>canBuyWithStripe: <strong style={{ color: entitlement.canBuyWithStripe ? "var(--success-text)" : "var(--danger-text)" }}>{String(entitlement.canBuyWithStripe)}</strong></div>
                <div>VITE_STRIPE_ENABLED: <strong>{String(STRIPE_ENABLED)}</strong></div>
              </div>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Diet pack modal ──────────────────────────────────────────────────────────

function Toast({ message, type, onClose }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 4000);
    return () => clearTimeout(timer);
  }, [onClose]);

  return (
    <div className={`kitchen-toast catalog-toast catalog-toast-${type}`}>
      <span>{message}</span>
      <button type="button" onClick={onClose} aria-label="Cerrar"><CloseIcon /></button>
    </div>
  );
}

function getDietPackDismissKey(packId) {
  return `diet_pack_modal_dismissed_${packId}`;
}

function isDietPackModalDismissed(packId) {
  try {
    return localStorage.getItem(getDietPackDismissKey(packId)) === "1";
  } catch {
    return false;
  }
}

function markDietPackModalDismissed(packId) {
  try {
    localStorage.setItem(getDietPackDismissKey(packId), "1");
  } catch {}
}

function DietPackInstallModal({ pack, onUseAsDefault, onDecline }) {
  const label = pack.dietLabel || pack.title;
  return (
    <div className="kitchen-modal-overlay" onClick={onDecline}>
      <div className="kitchen-modal catalog-purchase-modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="kitchen-modal-close" onClick={onDecline} aria-label="Cerrar"><CloseIcon /></button>
        <div className="catalog-purchase-modal-icon">
          <PackIcon />
        </div>
        <h2 className="catalog-purchase-modal-title">¿Usar esta dieta por defecto?</h2>
        <p className="catalog-purchase-modal-text">
          <strong>{label}</strong> está instalado. ¿Quieres usarlo por defecto al sugerir platos para un día o una semana?
        </p>
        <div className="catalog-purchase-modal-actions">
          <button type="button" className="kitchen-btn primary" onClick={onUseAsDefault}>Usar por defecto</button>
          <button type="button" className="kitchen-btn" onClick={onDecline}>Ahora no</button>
        </div>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8, textAlign: "center" }}>
          Puedes cambiar esto más tarde en Configuración &rsaquo; Filtro por dieta.
        </p>
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function CatalogPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const subscriptionsEnabled = useSubscriptionsEnabled();
  const { notify: notifyOnboarding } = useOnboarding();
  const { notify: notifyWeekly } = useWeeklyChallenge();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    notifyOnboarding("visit_catalog");
    emitOnboardingEvent(ONBOARDING_EVENTS.CATALOG_OPENED);
  }, []);
  const [activeTab, setActiveTab] = useState("all");
  const [search, setSearch] = useState("");
  const [packs, setPacks] = useState([]);
  const [wallet, setWallet] = useState(null);
  const [bitesConfig, setBitesConfig] = useState(null);
  const [plan, setPlan] = useState("basic");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const [bitesStoreOpen, setBitesStoreOpen] = useState(false);
  const [insufficientBitesPack, setInsufficientBitesPack] = useState(null);
  const [dietInstallModal, setDietInstallModal] = useState(null);
  // Pack detail modal: presentation state only ({ packId, closing })
  const [packDetail, setPackDetail] = useState(null);
  // Robot selector: { pack, pendingPaymentMethod }
  const [robotSelector, setRobotSelector] = useState(null);

  const openPackDetail = useCallback((pack) => {
    setPackDetail({ packId: String(pack.id), closing: false });
  }, []);

  const closePackDetail = useCallback(() => {
    setPackDetail((prev) => (prev && !prev.closing ? { ...prev, closing: true } : prev));
  }, []);

  useEffect(() => {
    if (!packDetail?.closing) return undefined;
    const timer = setTimeout(() => setPackDetail(null), 200);
    return () => clearTimeout(timer);
  }, [packDetail]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [hideInstalled, setHideInstalled] = useState(false);
  const [priceFilter, setPriceFilter] = useState("all");

  const showToast = useCallback((message, type = "success") => {
    setToast({ message, type });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  const loadCatalog = useCallback(async () => {
    setError("");
    try {
      const data = await fetchCached(catalogQuery(user));
      const prices = priceTable(data.bitesConfig?.bundles || []);
      setPacks((data.packs || []).map(pack => publicPack(pack, prices)));
      setPlan(data.plan || "basic");
      if (data.wallet) setWallet(data.wallet);
      if (data.bitesConfig) setBitesConfig(data.bitesConfig);
    } catch (err) {
      setError(err.message || "No se pudo cargar el catálogo.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const visiblePacks = useMemo(() => {
    const filtered = packs
      .filter((p) => !hideInstalled || !p.entitlement?.installed)
      .filter((p) => matchesTab(p, activeTab))
      .filter((p) => matchesSearch(p, search))
      .filter((p) => matchesPriceFilter(p, priceFilter));
    return [...filtered].sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
  }, [packs, activeTab, search, hideInstalled, priceFilter]);

  const hasActiveFilters = Boolean(search.trim()) || activeTab !== "all" || hideInstalled || priceFilter !== "all";

  const anyModalOpen = bitesStoreOpen || Boolean(insufficientBitesPack) || Boolean(dietInstallModal) || Boolean(robotSelector);

  useEffect(() => {
    if (!anyModalOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      if (robotSelector) setRobotSelector(null);
      else if (bitesStoreOpen) setBitesStoreOpen(false);
      else if (insufficientBitesPack) setInsufficientBitesPack(null);
      else if (dietInstallModal) setDietInstallModal(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [anyModalOpen, bitesStoreOpen, insufficientBitesPack, dietInstallModal]);

  const handlePackAction = useCallback(async (pack, paymentMethod, robotType = null) => {
    const { entitlement } = pack;

    if (entitlement.installed) return;

    if (paymentMethod === "buy-bites") {
      setBitesStoreOpen(true);
      return;
    }

    // Robot packs: show selector before any install action (skip if robot already provided)
    const isInstallAction = paymentMethod === "install" || paymentMethod === "bites" || (!paymentMethod && !entitlement.requiresPurchase);
    if (pack.isRobotPack && isInstallAction && !robotType) {
      setRobotSelector({ pack, pendingPaymentMethod: paymentMethod });
      return;
    }

    if (paymentMethod === "direct") {
      // If pack has Stripe checkout configured, redirect to Stripe
      if (pack.entitlement?.canBuyWithStripe) {
        if (!STRIPE_ENABLED) {
          showToast("Los pagos no están activados en este entorno (VITE_STRIPE_ENABLED).", "info");
          return;
        }
        try {
          const result = await createCheckoutSession({
            type: "pack",
            targetId: String(pack.id),
            targetName: pack.title
          });
          if (result?.url) {
            window.location.href = result.url;
          }
        } catch (err) {
          if (err.body?.code === "PACK_ALREADY_OWNED") {
            showToast("Ya tienes este pack activo.", "info");
          } else if (err.body?.code === "PAYMENTS_DISABLED") {
            showToast("Los pagos no están activados en el servidor. Activa PAYMENTS_ENABLED=true.", "error");
          } else {
            showToast(err.message || "No se pudo iniciar el pago.", "error");
          }
        }
        return;
      }

      // canBuyWithStripe is false — show a specific reason in DEV
      const e = pack.entitlement || {};
      if (IS_DEV) {
        if (!e.isPaid) {
          showToast("[DEV] Pack no marcado como de pago (isPaid=false). Actívalo en el panel admin.", "error");
        } else if (e.paymentMode !== "stripe") {
          showToast(`[DEV] Modo de pago es "${e.paymentMode}", debe ser "stripe". Cámbialo en el panel admin.`, "error");
        } else if (!e.stripePriceId) {
          showToast("[DEV] Falta el Stripe Price ID. Añádelo en el panel admin.", "error");
        } else {
          showToast("[DEV] La pasarela de pago está desactivada en el servidor (PAYMENTS_ENABLED).", "error");
        }
      } else {
        showToast("La pasarela de pago todavía no está conectada.", "info");
      }
      return;
    }

    if (entitlement.needsBitesPurchase || entitlement.requiresPurchase) {
      setBitesStoreOpen(true);
      return;
    }

    if (entitlement.canUnlockWithBites && !entitlement.owned) {
      try {
        const result = await apiSync(`/api/kitchen/catalog/packs/${pack.id}/unlock`, {
          method: "POST",
          body: JSON.stringify({ paymentMethod: "bites" })
        });
        if (result.newWallet) setWallet((prev) => ({ ...prev, ...result.newWallet }));
      } catch (err) {
        if (err.body?.code === "INSUFFICIENT_BITES" || err.message?.includes("INSUFFICIENT_BITES") || err.message?.includes("Bites suficientes")) {
          setInsufficientBitesPack(pack);
          return;
        }
        showToast(err.message || "Error al desbloquear el pack.", "error");
        return;
      }
    } else if (!entitlement.owned && entitlement.canClaimWithPlan) {
      try {
        await apiSync(`/api/kitchen/catalog/packs/${pack.id}/claim`, { method: "POST" });
      } catch (err) {
        if (!err.message?.includes("ya está en tu biblioteca")) {
          showToast(err.message || "Error al reclamar el pack.", "error");
          return;
        }
      }
    }

    try {
      const installBody = robotType ? JSON.stringify({ robotType }) : undefined;
      const result = await apiSync(`/api/kitchen/catalog/packs/${pack.id}/install`, {
        method: "POST",
        body: installBody
      });

      if (result.alreadyInstalled) {
        showToast("Este pack ya estaba instalado.", "info");
      } else {
        if (pack.slug === "ayuno-permanente-vol1") {
          showToast("🎉 Tu lista de la compra acaba de simplificarse muchísimo.", "success");
        } else if (result.isRobotPack && result.robotType) {
          showToast(`¡Pack instalado para ${getRobotLabel(result.robotType)}! ${result.dishesCreated} platos añadidos.`, "success");
        } else {
          showToast(`¡Pack instalado! ${result.dishesCreated} platos añadidos a tu biblioteca.`, "success");
        }
        notifyOnboarding("install_pack");
        notifyWeekly("pack_installed");
        if (
          result.isDietPack
          && canUseDietRandomization({
            subscriptionPlan: plan,
            planSource: user?.planSource,
            betaProActive: user?.betaProActive,
            betaPro: user?.betaPro,
            subscriptionsEnabled: subscriptionsEnabled === true
          })
          && !isDietPackModalDismissed(String(pack.id))
        ) {
          const isOwnerOrAdmin = String(user?.role || "").toLowerCase() === "owner"
            || String(user?.globalRole || "").toLowerCase() === "diod";
          if (isOwnerOrAdmin) {
            setDietInstallModal({ pack: { ...pack, dietLabel: result.dietLabel || pack.dietLabel } });
          }
        }
      }

      await loadCatalog();
    } catch (err) {
      if (err.message?.includes("NO_CREDITS_REMAINING") || err.message?.includes("crédito")) {
        showToast("Has agotado tus Bites para este mes.", "error");
      } else if (err.message?.includes("NOT_ENTITLED") || err.message?.includes("acceso")) {
        showToast("No tienes acceso a este pack.", "error");
      } else {
        showToast(err.message || "Error al instalar el pack.", "error");
      }
    }
  }, [loadCatalog, showToast, plan, user, subscriptionsEnabled]);

  const handleBuyBundle = useCallback((_bundle) => {
    const bundle = _bundle || {};
    const canBuyWithStripe = Boolean(bundle.isPaid)
      && bundle.paymentMode === "stripe"
      && String(bundle.stripePriceId || "").startsWith("price_");
    if (!canBuyWithStripe) {
      showToast("La pasarela de pago todavía no está conectada.", "info");
      return;
    }
    if (!STRIPE_ENABLED) {
      showToast("Los pagos no están activados en este entorno (VITE_STRIPE_ENABLED).", "info");
      return;
    }
    createCheckoutSession({
      type: "bites",
      targetId: String(bundle._id || bundle.id),
      targetName: bundle.name
    })
      .then((result) => {
        if (result?.url) window.location.href = result.url;
      })
      .catch((err) => {
        showToast(err.message || "No se pudo iniciar el pago.", "error");
      });
  }, [showToast]);

  const handleUninstall = useCallback(async (pack) => {
    try {
      const result = await apiSync(`/api/kitchen/catalog/packs/${pack.id}/install`, { method: "DELETE" });
      showToast(`Pack desinstalado. ${result.dishesRemoved} platos eliminados de tu biblioteca.`, "success");
      await loadCatalog();
    } catch (err) {
      showToast(err.message || "Error al desinstalar el pack.", "error");
    }
  }, [loadCatalog, showToast]);

  if (loading) {
    return (
      <KitchenLayout>
        <CatalogPageSkeleton />
      </KitchenLayout>
    );
  }

  return (
    <KitchenLayout>
      <div className="catalog-page">
        <PageHeader
          title="Catálogo"
          primaryAction={
            wallet && wallet.totalBites != null ? (
              <button
                type="button"
                className="catalog-bites-chip"
                onClick={() => setBitesStoreOpen(true)}
                title="Comprar más Bites"
                aria-label={`${wallet.totalBites} Bites disponibles — comprar más`}
              >
                <BitesIcon size={13} decorative />
                <span>{wallet.totalBites} Bites</span>
              </button>
            ) : null
          }
          footer={
            <div className="phdr-search-row">
              <div className="phdr-search-wrap">
                <span className="phdr-search-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                    <circle cx="11" cy="11" r="7" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                </span>
                <input
                  type="search"
                  className="phdr-search-input"
                  placeholder="Buscar packs, platos o ingredientes..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Buscar packs"
                />
              </div>
              <button
                type="button"
                className="phdr-icon-btn"
                onClick={() => setFilterOpen((v) => !v)}
                aria-expanded={filterOpen}
                aria-label="Mostrar filtros"
              >
                <svg width="17" height="17" viewBox="0 0 15 15" fill="none" aria-hidden="true">
                  <path d="M1 3h13M3.5 7h8M6 11h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
                </svg>
                {hasActiveFilters && <span className="phdr-filter-dot" aria-hidden="true" />}
              </button>
            </div>
          }
        >
          {filterOpen && (
            <div className="catalog-filter-panel">
              <div className="catalog-filter-section">
                <span className="catalog-filter-label">Categoría</span>
                <div className="catalog-filter-chips">
                  {TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`kitchen-filter-chip${activeTab === tab.id ? " is-active" : ""}`}
                      onClick={() => setActiveTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="catalog-filter-section">
                <span className="catalog-filter-label">Precio</span>
                <div className="catalog-filter-chips">
                  {PRICE_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`kitchen-filter-chip${priceFilter === f.id ? " is-active" : ""}`}
                      onClick={() => setPriceFilter(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="catalog-filter-check-row">
                <input
                  type="checkbox"
                  className="dishes-filter-check"
                  checked={hideInstalled}
                  onChange={(e) => setHideInstalled(e.target.checked)}
                />
                Ocultar ya instalados
              </label>
              {hasActiveFilters && (
                <button
                  type="button"
                  className="catalog-filter-clear"
                  onClick={() => { setActiveTab("all"); setHideInstalled(false); setPriceFilter("all"); setSearch(""); }}
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          )}
        </PageHeader>
        <p className="kitchen-muted">Las recetas son ideas para cocinar. No sustituyen el asesoramiento médico o nutricional. Revisa los ingredientes antes de cocinar.</p>

        {!loading && error && (
          <div className="kitchen-alert error catalog-error" role="alert">{error}
            <button type="button" className="kitchen-button secondary" onClick={() => { setLoading(true); loadCatalog(); }}>Reintentar</button>
          </div>
        )}

        {!loading && !error && packs.length === 0 && (
          <div className="hf-empty catalog-empty">
            <p className="hf-empty-title">Aún no hay colecciones disponibles</p>
            <p className="hf-empty-hint">Puedes crear tus propios platos en Mi Cocina.</p>
            <button type="button" className="kitchen-button" onClick={() => navigate("/kitchen/platos")}>Ir a Mi Cocina</button>
          </div>
        )}
        {!loading && !error && packs.length > 0 && visiblePacks.length === 0 && (
          <div className="hf-empty catalog-empty">
            <span className="hf-empty-icon"><PackIcon /></span>
            <p className="hf-empty-title">No hay packs con estos filtros</p>
            <p className="hf-empty-hint">Prueba con otra categoría o limpia los filtros para ver todo el catálogo.</p>
            <button
              type="button"
              className="kitchen-ui-button kitchen-ui-button-secondary"
              onClick={() => { setActiveTab("all"); setHideInstalled(false); setPriceFilter("all"); setSearch(""); }}
            >
              Limpiar filtros
            </button>
          </div>
        )}

        {!loading && !error && visiblePacks.length > 0 && (
          <div className="catalog-grid">
            {visiblePacks.map((pack, packIndex) => (
              <PackCard
                key={String(pack.id)}
                pack={pack}
                animIndex={packIndex}
                onAction={handlePackAction}
                onBuyBites={() => setBitesStoreOpen(true)}
                onOpenDetail={openPackDetail}
              />
            ))}
          </div>
        )}
      </div>

      {packDetail ? (() => {
        const detailPack = packs.find((entry) => String(entry.id) === packDetail.packId);
        if (!detailPack) return null;
        return (
          <PackDetailModal
            pack={detailPack}
            closing={packDetail.closing}
            onClose={closePackDetail}
            onAction={handlePackAction}
            onBuyBites={() => setBitesStoreOpen(true)}
            onUninstall={handleUninstall}
          />
        );
      })() : null}

      {robotSelector && (
        <RobotSelectorModal
          pack={robotSelector.pack}
          onClose={() => setRobotSelector(null)}
          onConfirm={(robotType) => {
            const { pack, pendingPaymentMethod } = robotSelector;
            setRobotSelector(null);
            handlePackAction(pack, pendingPaymentMethod, robotType);
          }}
        />
      )}

      {bitesStoreOpen && (
        <CatalogBitesStore
          bundles={bitesConfig?.bundles || []}
          onClose={() => setBitesStoreOpen(false)}
          onBuyBundle={handleBuyBundle}
        />
      )}

      {insufficientBitesPack && (
        <InsufficientBitesModal
          pack={insufficientBitesPack}
          onClose={() => setInsufficientBitesPack(null)}
          onBuyBites={() => {
            setInsufficientBitesPack(null);
            setBitesStoreOpen(true);
          }}
          onPayDirect={(pack) => {
            setInsufficientBitesPack(null);
            handlePackAction(pack, "direct");
          }}
        />
      )}

      {dietInstallModal && (
        <DietPackInstallModal
          pack={dietInstallModal.pack}
          onUseAsDefault={async () => {
            const packId = String(dietInstallModal.pack.id);
            markDietPackModalDismissed(packId);
            setDietInstallModal(null);
            try {
              await apiSync("/api/kitchen/household/preferences", {
                method: "PATCH",
                body: JSON.stringify({
                  randomizationUseDietFilter: true,
                  randomizationDefaultDietPackIds: [packId]
                })
              });
              showToast("Dieta activada por defecto para la randomización.", "success");
            } catch {
              showToast("No se pudo activar la dieta por defecto.", "error");
            }
          }}
          onDecline={() => {
            markDietPackModalDismissed(String(dietInstallModal.pack.id));
            setDietInstallModal(null);
          }}
        />
      )}

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={dismissToast}
        />
      )}
    </KitchenLayout>
  );
}
