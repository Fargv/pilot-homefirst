const stores = ["Mercadona","Carrefour","Lidl","Aldi","Alcampo","Eroski","Dia","Consum","Bonpreu"];
const known = { A46103834:"Mercadona", A60195278:"Lidl" };
const normalize = s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const money = s=>Array.from(s.matchAll(/\b(\d{1,5})[,.](\d\d)(?!\d)/g),m=>Number(m[1])*100+Number(m[2]));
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
export function parseReceipt({text="",qr},prefs={}) {
  const verified=parseQR(qr);
  const lines=normalize(text).split(/\n/);
  const head=lines.slice(0,15).join(" ");
  const nif=verified?.nif || head.match(/\b[a-h]\d{8}\b/)?.[0].toUpperCase() || "";
  const store=prefs.issuers?.[nif] || known[nif] || stores.find(name=>new RegExp("\\b"+name.toLowerCase()+"\\b").test(head)) || "";
  if (verified) return {store,amount:verified.amount};
  let total,paid,change,taxes,score=0,ended=false;
  for (const line of lines) {
    const values=money(line);
    if(/\b(?:efecti|fectivo)/.test(line))paid=values[0];
    if(/cambio|devolu|devilu/.test(line))change=values[0];
    if(/\btotal\b/.test(line) && values.length===2 && ended) taxes=values[0]+values[1];
    if(/\b(tot(?:al)?|a pagar|importe(?: total)?)\b/.test(line) && !/iva|remis|ventaja|avantag|ahorro|vendidos|imp\.\s|art\.|base|descuent/.test(line)){
      const rank=/a pa[gyv]er|a pagar/.test(line)?3:/\btot(?:al)?\b/.test(line)?2:1;
      if(rank>=2)ended=true;
      if(values.length===1 && values[0]>0 && rank>score){total=values[0];score=rank;}
    }
  }
  const cash=paid-change;
  if(cash>0 && (!total || Math.abs(cash-total)<=10))total=cash;
  if(!total && taxes>0)total=taxes;
  return {store,amount:total ? (total/100).toFixed(2) : ""};
}
