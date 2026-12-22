import { parseQR, parseReceipt, receiptEvidence } from "./receiptParser.js";

async function prepare(url,crop,angle,method="gray",readQR=true) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement("canvas");
  const width = img.width * (1 - 2*crop);
  canvas.width = Math.min(2000, width*(method==="native"?1:method==="enhanced"?4:2), Math.floor(4400*width/img.height));
  if (!canvas.width) throw Error("Formato no válido");
  canvas.height = img.height*canvas.width/width;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.translate(canvas.width/2, canvas.height/2);
  ctx.rotate(angle*Math.PI/180);
  ctx.scale(canvas.width/width,canvas.width/width);
  ctx.drawImage(img,-img.width/2,-img.height/2);
  const pixels = ctx.getImageData(0,0,canvas.width,canvas.height);
  let qr;
  if(readQR){
    const {default:decode} = await import("jsqr");
    qr = decode(pixels.data,canvas.width,canvas.height)?.data;
  }
  if(method==="native")return {canvas,qr};
  if(method==="enhanced")enhanceReceiptPixels(pixels.data,canvas.width,canvas.height);
  else {
    // Stretch grayscale contrast, excluding the darkest/lightest 1%.
    const counts=new Uint32Array(256);
    for(let i=0;i<pixels.data.length;i+=4){
      const gray=Math.round(pixels.data[i]*.3+pixels.data[i+1]*.59+pixels.data[i+2]*.11);
      pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=gray;counts[gray]++;
    }
    const cutoff=canvas.width*canvas.height*.01;
    let lo=0,hi=255,n=0;
    while(lo<255 && n+counts[lo]<=cutoff)n+=counts[lo++];
    n=0;while(hi>lo && n+counts[hi]<=cutoff)n+=counts[hi--];
    if(hi>lo)for(let i=0;i<pixels.data.length;i+=4)
      pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=(pixels.data[i]-lo)*255/(hi-lo);
  }
  ctx.putImageData(pixels,0,0);
  return {canvas,qr};
}

export function enhanceReceiptPixels(data,w,h) {
  // Local background compensation for uneven lighting and faded thermal paper.
  const stride=w+1;
  const sum = new Float64Array((w+1)*(h+1));
  for (let y=0;y<h;y++) {
    let line=0;
    for (let x=0;x<w;x++){
      const i=4*(y*w+x);
      line += data[i]*.3+data[i+1]*.59+data[i+2]*.11;
      sum[(y+1)*(w+1)+x+1]=sum[y*(w+1)+x+1]+line;
    }
  }
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const i=4*(y*w+x);
    const a=Math.max(0,x-24), b=Math.min(w,x+25);
    const top=Math.max(0,y-24), bottom=Math.min(h,y+25);
    const t=top*stride, d=bottom*stride;
    const mean=(sum[d+b]-sum[d+a]-sum[t+b]+sum[t+a])/((b-a)*(bottom-top));
    const value=240+(data[i]*.3+data[i+1]*.59+data[i+2]*.11-mean)*5;
    data[i]=data[i+1]=data[i+2]=value;
  }
  return data;
}

export function needsSecondPass(text) {
  return /\b(?:cambio|devoluci[oó]n)\s+\d+[.,](?!\d{2}\b)\d+/i.test(text);
}

// The scan metadata is transient and deliberately contains no raw OCR text.
export function chooseReceiptRead(reads, preferredMethod=null) {
  const valid=reads.filter(r=>r.amount>0);
  const groups=[...new Set(valid.map(r=>r.amount))].map(amount=>{
    const same=valid.filter(r=>r.amount===amount);
    return {amount, count:same.length, strong:same.some(r=>r.strong),
      score:Math.max(...same.map(r=>r.score)), reads:same};
  }).sort((a,b)=>Number(b.strong)-Number(a.strong)||b.count-a.count||b.score-a.score);
  const [best,other]=groups;
  if(!best)return "";
  if(!other || (best.strong&&!other.strong) || (best.strong===other.strong&&best.count>other.count))
    return (best.amount/100).toFixed(2);
  if(!best.strong&&!other.strong && preferredMethod){
    const trained=valid.find(r=>r.method===preferredMethod && r.score>=3);
    if(trained)return (trained.amount/100).toFixed(2);
  }
  return "";
}

export async function readReceipt(url,crop=0,angle=0,prefs={},report=()=>{},onEvidence=()=>{},preferredMethod=()=>null,signal) {
  signal?.throwIfAborted();
  const {canvas,qr}=await prepare(url,crop,angle);
  signal?.throwIfAborted();
  const fiscal=parseQR(qr);
  const summary=fiscal && parseReceipt({qr},prefs);
  if(summary?.store)return summary;
  let worker;
  let abortReading;
  const cancelled=signal && new Promise((_,reject)=>{
    abortReading=()=>reject(new DOMException("Lectura cancelada","AbortError"));
    signal.addEventListener("abort",abortReading,{once:true});
  });
  // Attach a handler even if the worker has not finished starting yet.
  cancelled?.catch(()=>{});
  const duringScan=promise=>cancelled?Promise.race([promise,cancelled]):promise;
  let second = false;
  const reads=[];
  let store="";
  report("Preparando el lector…");
  try {
    const {createWorker}=await import("tesseract.js");
    worker=await createWorker("spa",1,{workerPath:"/ocr/worker.min.js",corePath:"/ocr/tesseract-core-lstm.wasm.js",langPath:location.origin+"/ocr",workerBlobURL:false,
      logger: ({status,progress}) => {
        if (status === "recognizing text") report(second ? "Comprobando el total…" : "Leyendo el ticket…", progress);
      }});
    signal?.throwIfAborted();
    for(const method of ["gray","native","enhanced"]){
      try {
        second=reads.length>0;
        if(second)report("Comprobando el total…");
        const image=method==="gray"?canvas:(await prepare(url,crop,angle,method,false)).canvas;
        signal?.throwIfAborted();
        await duringScan(worker.setParameters({tessedit_pageseg_mode:method==="gray"?"4":"6"}));
        const {data}=await duringScan(worker.recognize(image));
        const evidence=receiptEvidence(data.text);
        const parsed=parseReceipt({text:data.text,qr},prefs);
        store ||= parsed.store;
        if(fiscal && store)return {store,amount:fiscal.amount};
        reads.push({method,...evidence});
        // Weak, missing or conflicting reads are cross-checked, never guessed.
        if(!fiscal && store && evidence.strong && !needsSecondPass(data.text)
          && !reads.some(r=>r.strong&&r.amount!==evidence.amount))break;
      } catch(error) {
        if(signal?.aborted || !reads.length)throw error;
        // An optional alternate pass can fail on memory-constrained devices.
        break;
      }
    }
    if(fiscal)return {store,amount:fiscal.amount};
    onEvidence(reads);
    return {store,amount:chooseReceiptRead(reads,preferredMethod(store))};
  } catch(error) {
    if(summary)return summary;
    throw error;
  } finally {
    if(abortReading)signal.removeEventListener("abort",abortReading);
    await worker?.terminate();
  }
}
