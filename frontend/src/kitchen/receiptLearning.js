// Device-only OCR calibration. The only persisted data is a finite set of
// counters for predefined supermarket names and OCR methods, never amounts,
// dates, images, receipt text, account IDs, or arbitrary user input.
import { stores } from "./receiptParser.js";

export const receiptMethods = ["gray", "native", "enhanced"];
const key = "lunchfy.receipt-calibration.v1";
const bucket = store => stores.find(name => name.toLowerCase() === String(store || "").toLowerCase()) || "other";
const count = n => Number.isInteger(n) && n >= 0 ? Math.min(n, 30) : 0;
function sanitize(input) {
  const clean = {};
  for (const name of [...stores, "other"]) {
    if (!input?.[name]) continue;
    clean[name] = Object.fromEntries(receiptMethods.map(method => {
      const pair = input[name]?.[method];
      return [method, [count(pair?.[0]), count(pair?.[1])]];
    }));
  }
  return clean;
}
function storageOrDefault(storage) {
  return storage ?? globalThis.localStorage;
}
function read(storage) {
  try { return sanitize(JSON.parse(storageOrDefault(storage).getItem(key) || "{}")); }
  catch { return {}; }
}
export function learnReceipt(reads, store, amount, storage) {
  if (!Array.isArray(reads) || !/^\d{1,5}(?:\.\d{1,2})?$/.test(String(amount))) return;
  const cents = Math.round(Number(amount) * 100);
  if (!cents) return;
  const data = read(storage), name = bucket(store);
  const byMethod = new Map(reads.filter(r => receiptMethods.includes(r.method)).map(r => [r.method,r.amount]));
  if (![...byMethod.values()].some(n => n === cents)) return;
  const stats = data[name] ||= Object.fromEntries(receiptMethods.map(method => [method,[0,0]]));
  for (const [method, value] of byMethod) {
    if (!Number.isInteger(value) || value <= 0) continue;
    let [correct, incorrect] = stats[method];
    // Cap memory and let recent corrections outweigh stale observations.
    if (correct + incorrect >= 30) { correct = Math.floor(correct / 2); incorrect = Math.floor(incorrect / 2); }
    stats[method] = [correct + Number(value === cents), incorrect + Number(value !== cents)];
  }
  try { storageOrDefault(storage).setItem(key,JSON.stringify(data)); } catch { /* Optional, unavailable in private/restricted browsers. */ }
}
export function preferredReceiptMethod(store, storage) {
  const stats = read(storage)[bucket(store)];
  if (!stats) return null;
  const ranked = receiptMethods.map(method => {
    const [correct,incorrect] = stats[method];
    return {method,correct,score:correct-incorrect};
  }).sort((a,b)=>b.score-a.score);
  // Only a repeatedly successful method can break a weak tie; no change
  // to fiscal QR, corroborated totals, or agreement between independent reads.
  return ranked[0].correct >= 3 && ranked[0].score >= 3 && ranked[0].score-ranked[1].score >= 3 ? ranked[0].method : null;
}
export function resetReceiptLearning(storage) {
  try { storageOrDefault(storage).removeItem(key); } catch { /* optional storage */ }
}
