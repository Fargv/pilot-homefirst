// Accept only the reviewed fields. Never store images, QR URLs or raw receipt text.
export function reviewedReceipt(input) {
  const {receiptDate,issuer,aliases=[]}=input;
  if (receiptDate && (typeof receiptDate!=="string" || !/^\d{4}-\d\d-\d\d$/.test(receiptDate)
    || !Number.isFinite(Date.parse(receiptDate)) || !new Date(receiptDate).toISOString().startsWith(receiptDate)
    || Date.parse(receiptDate)>Date.now()+86400000)) throw Error("Revisa la fecha del ticket.");
  if(issuer && (typeof issuer!=="string" || !/^[A-Z0-9]{9}$/.test(issuer))) throw Error("Emisor no válido.");
  if(!Array.isArray(aliases) || aliases.length>80 || aliases.some(pair=>!Array.isArray(pair) || pair.length!==2 ||
    pair.some(s=>typeof s!=="string" || !/^[a-z ]{1,70}$/.test(s)))) throw Error("Revisa los productos del ticket.");
  return {receiptDate:receiptDate||null,issuer:issuer||null,aliases};
}

export function preferences(history,stores) {
  const recent=[];
  const issuers={};
  const aliases={};
  for(const entry of history){
    const id=String(entry.storeId);
    if(stores.has(id)){
      if(!recent.includes(id))recent.push(id);
      if(entry.issuer)issuers[entry.issuer] ??= stores.get(id);
    }
    for(const [key,value] of entry.aliases||[])aliases[key] ??=value;
  }
  return {recent,issuers,aliases,hideAmount:history.length>=2 && history.slice(0,2).every(s=>s.amount==null)};
}
