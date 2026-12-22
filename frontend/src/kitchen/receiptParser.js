export const stores = ["Mercadona","Carrefour","Lidl","Aldi","Alcampo","Eroski","Dia","Consum","Bonpreu","Ahorramas","El Corte Inglés","Hipercor"];
const known = { A46103834:"Mercadona", A60195278:"Lidl", A28600278:"Ahorramas", A28425270:"Carrefour", A28017895:"El Corte Inglés", A28164754:"Dia", B48231351:"Eroski" };
const normalize = s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
// Read printed currency, including European thousands separators and OCR spacing.
const moneyPattern = /(?<![\d.,])(?:\d{1,3}(?:[. \u00a0]\d{3})+|\d{1,5})\s*[,.]\s*\d{2}(?![\d.,])/g;
const money = s=>Array.from(s.matchAll(moneyPattern),m=>{
  const parts=m[0].trim().match(/^(.*)[,.]\s*(\d{2})$/);
  return Number(parts[1].replace(/[.\s]/g,""))*100+Number(parts[2]);
}).filter(n=>Number.isSafeInteger(n) && n>=0 && n<=9999999);
const totalLabel=/\b(?:a pagar|a payer|importe total|total a pagar|total a payer|total compra|total ticket|total factura|total cobrado|totaal|tot(?:al)?|importe|imp)\b/;
const excluded=/\b(?:iva|tva|igic|remis\w*|ventaja\w*|avantag\w*|ahorro\w*|vendidos|articles?|articulos?|art|base|descuent\w*|promocion\w*|economi\w*|subtotal|ali[mn][ei][mn]?[e]?nta[i]?[tr][re]|ali\w{0,3}menta\w*|alimentaria|alimentario|entregado|acumulad\w*|fidelidad|cuota|neto|bruto|impuestos)\b/;
const paymentLabel=/\b(?:tarjeta|carte bancaire|cartes bancaires|visa|mastercard|pago con tarjeta|pagado|card|contactless)\b/;
const cashLabel=/\b(?:efectivo|efecti\w*|fectivo|entrega efectivo|esp[eè]ces|cash)\b/;
const changeLabel=/\b(?:cambio|devolu\w*|devilu\w*|monnaie|rendu|terug|ambio)\b/;
const paymentOnly=/^[\s€$]*(?:eur|euros?)?\s*[-+]?\s*(?:\d{1,3}(?:[. ]\d{3})+|\d{1,5})\s*[,.]\s*\d{2}\s*(?:€|eur|euros?)?\s*$/;
function receiptLines(text){
  return normalize(text).split(/\r?\n/).map(line=>line
    .replace(/\bt[0o]t[a4][l1i]\b/g,"total").replace(/\bt[0o]t\b/g,"tot").replace(/\btota[\]1i]\b|\btota\](?=\s|$)/g,"total")
    .replace(/\bt\s+o\s+t\s+a\s+l\b/g,"total")
    .replace(/\b[a41]\s+p[a4]g[a4]r\b/g,"a pagar").replace(/\b(\d+\s+art\.?\s+)tot[.,]\s*compra\b/g,"$1total compra")
    .replace(/\ba pav[eé]r\b/g,"a payer").replace(/\bmonnate\b/g,"monnaie").replace(/\bali[mn]ent[ai][it]r[eé]\b/g,"alimentaire").replace(/\beur\s*:/g,"eur").trim()).filter(Boolean);
}
function lineAmount(lines,index){
  const values=money(lines[index]);
  if(values.length===0 && paymentOnly.test(lines[index+1]||""))return money(lines[index+1]);
  return values;
}
function dateValue(value) {
  const match=value.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b/);
  if (!match) return "";
  const d=[match[3].padStart(4,"20"),match[2].padStart(2,"0"),match[1].padStart(2,"0")].join("-");
  const parsed=new Date(d);
  return Number.isFinite(+parsed) && parsed.toISOString().startsWith(d) && +parsed<=Date.now()+86400000 ? d : "";
}
export function parseQR(raw) {
  if (!raw) return null;
  let url;
  try { url=new URL(raw); } catch { return null; }
  if(url.protocol!=="https:" || !/^(?:www\d*|prewww\d*)\.agenciatributaria\.gob\.es$/.test(url.hostname)
    || !/\/ValidarQR(?:NoVeriFactu)?$/i.test(url.pathname)) return null;
  const nif=url.searchParams.get("nif")?.toUpperCase();
  const amount=url.searchParams.get("importe");
  const date=dateValue(url.searchParams.get("fecha")||"");
  if(!date || !/^[A-Z0-9]{9}$/.test(nif||"") || !/^\d{1,5}[,.]\d\d$/.test(amount))return null;
  return {nif,amount:amount.replace(",",".")};
}
// A receipt is not a list of products. Keep separate evidence for the final
// total, payment and tax block; never pick the largest number on the receipt.
export function receiptEvidence(text="") {
  const lines=receiptLines(text);
  const candidates=[], card=[], paid=[], changes=[], taxTotals=[];
  let ended=false, taxSection=false;
  for(let i=0;i<lines.length;i++){
    const line=lines[i], values=lineAmount(lines,i);
    if (/\b(?:base imponible|total iva|cuota)\b/.test(line) || (ended && /^\s*(?:iva|tva|igic)\b/.test(line))) taxSection=true;
    if(cashLabel.test(line) && !changeLabel.test(line) && values.length===1) paid.push(values[0]);
    if(changeLabel.test(line) && values.length===1) changes.push(values[0]);
    if(paymentLabel.test(line) && !excluded.test(line) && values.length===1) card.push(values[0]);
    if(!totalLabel.test(line))continue;
    if (/\b(?:iva|tva|igic|base|cuota)\b/.test(line) || taxSection || (ended && /^total\s+\d/.test(line) && values.length>=2)) {
      // Spanish IVA summary often prints TOTAL base + tax, or base + tax + gross.
      if ((ended || taxSection) && /^total(?:\s*\(?€\)?)?\s+\d/.test(line) && values.length>=2) {
        const sum=values[0]+values[1];
        if(values.length===2 || Math.abs(sum-values[2])<=1)taxTotals.push(sum);
      }
      continue;
    }
    // Article counts are allowed only as a prefix to an explicit purchase total.
    const pricedLine=line.replace(/^\D{0,3}\d+\s+art(?:iculos?|icles?)?(?:\(s\))?\.?\s+[-–—:]*\s*(?=(?:tot(?:al|aal)?|a pagar|a payer)\b)/,"");
    if(excluded.test(pricedLine) || /\bsous[- ]total\b/.test(line) || cashLabel.test(line) || changeLabel.test(line))continue;
    const rank=/\ba paga[ry]\b|\ba payer\b|\bimporte total\b|\btotal (?:compra|ticket|factura|cobrado)\b/.test(line)?4:/\btot(?:al|aal)?\b/.test(line)?3:1;
    if(rank>=3)ended=true;
    if(values.length===1 && values[0]>0)candidates.push({amount:values[0],rank});
  }
  const cash=paid.length===1 && changes.length===1 && paid[0]>changes[0] ? paid[0]-changes[0] : null;
  const cardTotal=card.length && card.every(n=>n===card[0]) && card[0]>0 ? card[0] : null;
  const taxes=taxTotals.length && taxTotals.every(n=>n===taxTotals[0]) ? taxTotals[0] : null;
  // Do not mistake partial card payments for the total. Only use tender
  // evidence if it agrees with the printed amount or no printed total exists.
  const corroboration=[cash,cardTotal,taxes].filter(n=>n>0);
  const distinct=[...new Set(candidates.map(c=>c.amount))];
  const scored=distinct.map(amount=>{
    const rank=Math.max(...candidates.filter(c=>c.amount===amount).map(c=>c.rank));
    const agreed=corroboration.filter(n=>n===amount).length;
    return {amount,score:rank+agreed*3,strong:agreed>0,rank};
  }).sort((a,b)=>b.score-a.score);
  const best=scored[0];
  if(best && scored[1]?.score===best.score)return {amount:null,score:0,strong:false};
  if(best){
    // A one-digit OCR error near the actual cash or tax total is common;
    // reconcile only narrowly and do not use a contradictory payment.
    const near=corroboration.filter(n=>Math.abs(n-best.amount)<=10);
    if(!best.strong && near.length && near.every(n=>n===near[0]))
      return {amount:near[0],score:best.rank+3,strong:true};
    return best;
  }
  if(corroboration.length && corroboration.every(n=>n===corroboration[0]))
    return {amount:corroboration[0],score:corroboration.length>1?6:2,strong:corroboration.length>1};
  return {amount:null,score:0,strong:false};
}

function storeFromText(text,prefs,verified){
  const head=receiptLines(text).slice(0,15).join(" ");
  const nif=verified?.nif || head.match(/\b[a-h]\d{8}\b/)?.[0].toUpperCase() || "";
  return prefs.issuers?.[nif] || known[nif] || stores.find(name=>new RegExp("\\b"+normalize(name)+"\\b").test(head)) || "";
}
export function parseReceipt({text="",qr},prefs={}) {
  const verified=parseQR(qr);
  const store=storeFromText(text,prefs,verified);
  if(verified)return {store,amount:verified.amount};
  const {amount}=receiptEvidence(text);
  return {store,amount:amount ? (amount/100).toFixed(2) : ""};
}

// Prefer corroborated readings. If two uncorroborated OCR passes disagree,
// ask for confirmation instead of silently inventing the expense.
export function mergeReceiptReads(first,second,qr,prefs={}){
  const a=parseReceipt({text:first,qr},prefs), b=parseReceipt({text:second,qr},prefs);
  if(parseQR(qr)) return {store:a.store||b.store,amount:a.amount};
  const x=receiptEvidence(first), y=receiptEvidence(second);
  let amount="";
  if(a.amount===b.amount)amount=a.amount;
  else if(x.strong && (!y.strong || x.score>y.score))amount=a.amount;
  else if(y.strong && (!x.strong || y.score>x.score))amount=b.amount;
  else if(!a.amount && b.amount)amount=b.amount;
  else if(!b.amount && a.amount)amount=a.amount;
  else if(x.score>=4 && y.score<3)amount=a.amount;
  else if(y.score>=4 && x.score<3)amount=b.amount;
  return {store:a.store||b.store,amount};
}
