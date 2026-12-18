const stores = ["Mercadona","Carrefour","Lidl","Aldi","Alcampo","Eroski","Dia","Consum","Bonpreu"];
const known = { A46103834:"Mercadona", A60195278:"Lidl" };
const normalize = s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
export const productKey = s=>normalize(s).replace(/\b(?:hacendado|del|con|de|la|el|las|los|kg|ml|gr|x?\d+(?:kg|ml|g|l|ud)?)\b/g," ").replace(/[^a-z ]/g," ").trim().replace(/\s+/g," ").slice(0,70);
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
  return {date,nif,amount:amount.replace(",",".")};
}
export function parseReceipt({text="",qr},prefs={}) {
  const verified=parseQR(qr);
  const lines=normalize(text).split(/\n/);
  const head=lines.slice(0,15).join(" ");
  const nif=verified?.nif || head.match(/\b[a-h]\d{8}\b/)?.[0].toUpperCase() || "";
  const store=prefs.issuers?.[nif] || known[nif] || stores.find(name=>new RegExp("\\b"+name.toLowerCase()+"\\b").test(head)) || "";
  const products=[];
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
      continue;
    }
    if(ended || /tarjeta|factura|pago|efectivo|descuent|^-|\d\d\s*-|%\s*|eur\/|^\s*\d+\s*x\s*\d+[.,]|[0-9]{6}/.test(line))continue;
    const match=line.match(/^(.+?)\s+(\d{1,5}[.,]\d{2})/);
    if(!match)continue;
    const key=productKey(match[1].replace(/\b\d+x\d+\b/g," "));
    if(/[a-z]{3}/.test(key) && !products.includes(key))products.push(key);
  }
  const cash=paid-change;
  if(cash>0 && (!total || Math.abs(cash-total)<=10))total=cash;
  if(!total && taxes>0)total=taxes;
  return {store,nif,date:verified?.date||dateValue(text),amount:verified?.amount||(total?(total/100).toFixed(2):""),products:products.slice(0,80),fromQR:!!verified};
}
function similarity(a,b) {
  if(a===b)return 1;
  if(Math.min(a.length,b.length)<4)return 0;
  if(a.startsWith(b)||b.startsWith(a))return .85;
  let row=Array.from({length:b.length+1},(_,i)=>i);
  for (const x of a) {
    const next=[row[0]+1];
    for(let i=0;i<b.length;i++)next.push(Math.min(row[i+1]+1,next[i]+1,row[i]+Number(x!==b[i])));
    row=next;
  }
  return 1-row[b.length]/Math.max(a.length,b.length);
}
export function propose(products,items,aliases={}) {
  const options=items.map(item=>({id:String(item.itemId),key:productKey(item.displayName)})).filter(o=>o.key);
  return products.map(key=>{
    const tokens=key.split(" ");
    const ranked=options.map(o=>{
      const words=o.key.split(" ");
      const score=(typeof aliases[key]==="string" && productKey(aliases[key])===o.key) || key===o.key ? 1 : words.reduce((sum,w)=>sum+Math.max(...tokens.map(t=>similarity(t,w))),0)/words.length;
      return {...o,score};
    }).sort((a,b)=>b.score-a.score);
    const best=ranked[0];
    const suggested=best?.score>=.6?best.id:"";
    return {key,suggested,selected:suggested && best.score>=.84 && best.score-(ranked[1]?.score||0)>.12 ? suggested:""};
  });
}
