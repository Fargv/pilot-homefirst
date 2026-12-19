export const DEFAULT_THEME_ID = "lunchfy-light";
export const DEFAULT_DARK_THEME_ID = "lunchfy-dark";
export const PREMIUM_THEME_PLANS = ["pro", "premium"];
export const BASIC_THEME_PLANS = ["basic", "pro", "premium"];

const shared = {
  "--hf-bg-gradient": "var(--app-bg)", "--card-shadow": "var(--shadow-card)",
  "--btn-shadow-primary": "none", "--shadow-brand": "none",
  "--hf-surface-mint": "var(--surface-muted)", "--hf-surface-peach": "var(--surface-muted)",
  "--premium-bg": "var(--surface-muted)", "--premium-text": "var(--text-secondary)",
  "--premium-border": "var(--border-soft)"
};

export const APP_THEMES = [
  {
    id: DEFAULT_THEME_ID, name: "Lunchfy", label: "Claro", mode: "light",
    availableForPlans: BASIC_THEME_PLANS, anchors: { primary: "#2457D6", secondary: "#F4F5F7" },
    tokens: {
      ...shared, "--app-bg": "#F4F5F7", "--app-bg-soft": "#ECEEF2", "--surface": "#FFFFFF",
      "--surface-elevated": "#FFFFFF", "--surface-muted": "#F4F5F7", "--surface-glass": "#FFFFFF",
      "--text-primary": "#17181A", "--text-secondary": "#4E535B", "--text-muted": "#727984",
      "--text-inverse": "#FFFFFF", "--border-soft": "#E0E3E8", "--border-strong": "#C7CBD2",
      "--border-focus": "#2457D6", "--input-bg": "#FFFFFF", "--input-border": "#CDD1D8",
      "--input-text": "#17181A", "--input-placeholder": "#858B95", "--input-focus-bg": "#FFFFFF",
      "--input-focus-border": "#2457D6", "--card-bg": "#FFFFFF", "--card-border": "#E0E3E8",
      "--background-element": "#F4F5F7", "--border-subtle": "#E0E3E8",
      "--shadow-card": "0 1px 2px rgba(20,24,31,.04)", "--button-primary-bg": "#2457D6",
      "--button-primary-text": "#FFFFFF", "--button-secondary-bg": "#F0F3FA",
      "--button-secondary-text": "#1F4DBD", "--nav-bg": "#FFFFFF", "--nav-active-bg": "#EDF2FF",
      "--nav-active-text": "#2457D6", "--nav-muted-text": "#727984", "--chip-bg": "#F4F5F7",
      "--chip-text": "#4E535B", "--chip-active-bg": "#2457D6", "--chip-active-text": "#FFFFFF",
      "--chip-border": "#E0E3E8", "--modal-bg": "#FFFFFF", "--modal-border": "#E0E3E8",
      "--dropdown-bg": "#FFFFFF", "--dropdown-hover-bg": "#F4F5F7", "--dropdown-selected-bg": "#EDF2FF",
      "--hf-brand": "#2457D6", "--hf-brand-dark": "#1F4DBD", "--hf-brand-darker": "#173D9C",
      "--hf-brand-light": "#547CE0", "--hf-brand-strong": "#1F4DBD", "--hf-primary": "#2457D6",
      "--hf-primary-strong": "#1F4DBD", "--hf-brand-rgb": "36,87,214", "--skeleton-base": "#E5E7EB",
      "--skeleton-highlight": "#F8F9FA", "--skeleton-accent": "rgba(36,87,214,.10)"
    }
  },
  {
    id: DEFAULT_DARK_THEME_ID, name: "Lunchfy", label: "Oscuro", mode: "dark",
    availableForPlans: BASIC_THEME_PLANS, anchors: { primary: "#7DA2FF", secondary: "#17191D" },
    tokens: {
      ...shared, "--app-bg": "#111317", "--app-bg-soft": "#191C21", "--surface": "#191C21",
      "--surface-elevated": "#20242A", "--surface-muted": "#24282F", "--surface-glass": "#191C21",
      "--text-primary": "#F3F4F6", "--text-secondary": "#C6CAD1", "--text-muted": "#969DA8",
      "--text-inverse": "#111317", "--border-soft": "#30353D", "--border-strong": "#474E59",
      "--border-focus": "#7DA2FF", "--input-bg": "#20242A", "--input-border": "#748091",
      "--input-text": "#F3F4F6", "--input-placeholder": "#9299A4", "--input-focus-bg": "#20242A",
      "--input-focus-border": "#7DA2FF", "--card-bg": "#191C21", "--card-border": "#30353D",
      "--background-element": "#24282F", "--border-subtle": "#30353D", "--shadow-card": "0 1px 2px rgba(0,0,0,.18)",
      "--button-primary-bg": "#7DA2FF", "--button-primary-text": "#111317", "--button-secondary-bg": "#273249",
      "--button-secondary-text": "#B8CAFF", "--nav-bg": "#191C21", "--nav-active-bg": "#273249",
      "--nav-active-text": "#AFC4FF", "--nav-muted-text": "#969DA8", "--chip-bg": "#24282F",
      "--chip-text": "#C6CAD1", "--chip-active-bg": "#7DA2FF", "--chip-active-text": "#111317",
      "--chip-border": "#30353D", "--modal-bg": "#20242A", "--modal-border": "#30353D",
      "--dropdown-bg": "#20242A", "--dropdown-hover-bg": "#292E35", "--dropdown-selected-bg": "#273249",
      "--hf-brand": "#7DA2FF", "--hf-brand-dark": "#9AB7FF", "--hf-brand-darker": "#C5D4FF",
      "--hf-brand-light": "#AFC4FF", "--hf-brand-strong": "#7DA2FF", "--hf-primary": "#7DA2FF",
      "--hf-primary-strong": "#AFC4FF", "--hf-brand-rgb": "125,162,255", "--skeleton-base": "#292E35",
      "--skeleton-highlight": "#343A43", "--skeleton-accent": "rgba(125,162,255,.12)"
    }
  }
];

const LEGACY_DARK = new Set(["jet-whale", "bright-stone", "turquoise-black", "midnight-forest", "deep-ocean", "warm-ember"]);
const LEGACY_LIGHT = new Set(["tomato-cream", "blush-tomato", "soft-blue-kitchen", "periwinkle-lavender", "royal-pink", "sage-cream", "peach-vanilla", "lavender-mist", "sulu-fir"]);
export const APP_THEME_IDS = APP_THEMES.map(theme => theme.id);
export function getAppTheme(id) { return id === DEFAULT_DARK_THEME_ID || LEGACY_DARK.has(id) ? APP_THEMES[1] : APP_THEMES[0]; }
export function isAppThemeId(value) { const id=String(value||""); return APP_THEME_IDS.includes(id)||LEGACY_DARK.has(id)||LEGACY_LIGHT.has(id); }
export function isThemeAvailableForPlan() { return true; }
export function isBasicTheme() { return true; }
export function getDefaultThemeIdForMode(mode) { return mode === "dark" ? DEFAULT_DARK_THEME_ID : DEFAULT_THEME_ID; }
export function resolveThemeIdForAccess(id) { return getAppTheme(id).id; }
export function getSystemPreferredThemeId() {
  try { return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? DEFAULT_DARK_THEME_ID : DEFAULT_THEME_ID; }
  catch { return DEFAULT_THEME_ID; }
}

// Keep the API contract compatible with deployed servers and existing profiles.
export function themeIdForPersistence(id) {
  return getAppTheme(id).mode === "dark" ? "jet-whale" : "tomato-cream";
}
