import { parseQR, parseReceipt } from "./receiptParser.js";

async function prepare(url,crop,angle) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement("canvas");
  const width = img.width * (1 - 2*crop);
  canvas.width = Math.min(2000, width*4, Math.floor(4400*width/img.height));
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
  const {default:decode} = await import("jsqr");
  const qr = decode(pixels.data,canvas.width,canvas.height)?.data;
  // Local background compensation for uneven lighting and faded thermal paper.
  const w = canvas.width, h = canvas.height;
  const sum = new Float64Array((w+1)*(h+1));
  for (let y=0;y<h;y++) {
    let line=0;
    for (let x=0;x<w;x++){
      const i=4*(y*w+x);
      line += pixels.data[i]*.3+pixels.data[i+1]*.59+pixels.data[i+2]*.11;
      sum[(y+1)*(w+1)+x+1]=sum[y*(w+1)+x+1]+line;
    }
  }
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const i=4*(y*w+x);
    const a=Math.max(0,x-24), b=Math.min(w,x+25);
    const t=Math.max(0,y-24)*(w+1), d=Math.min(h,y+25)*(w+1);
    const mean=(sum[d+b]-sum[d+a]-sum[t+b]+sum[t+a])*(w+1)/((b-a)*(d-t));
    const value=240+(pixels.data[i]*.3+pixels.data[i+1]*.59+pixels.data[i+2]*.11-mean)*5;
    pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;
  }
  ctx.putImageData(pixels,0,0);
  return {canvas,qr};
}

export function needsSecondPass(text) {
  return /\bcambio\s+\d+[.,](?!\d{2}\b)\d+/i.test(text);
}

export async function readReceipt(url,crop=0,angle=0,prefs={},report=()=>{}) {
  const {canvas,qr}=await prepare(url,crop,angle);
  const fiscal=parseQR(qr);
  const summary=fiscal && parseReceipt({qr},prefs);
  if (summary?.store) return summary;
  let worker;
  let second = false;
  report("Preparando el lector…");
  try {
    const {createWorker}=await import("tesseract.js");
    worker=await createWorker("spa",1,{workerPath:"/ocr/worker.min.js",corePath:"/ocr/tesseract-core-lstm.wasm.js",langPath:location.origin+"/ocr",workerBlobURL:false,
      logger: ({status,progress}) => {
        if (status === "recognizing text") report(second ? "Comprobando el total…" : "Leyendo el ticket…", progress);
      }});
    await worker.setParameters({tessedit_pageseg_mode:"6"});
    const {data}=await worker.recognize(canvas);
    let text=data.text;
    // An extra or missing decimal in the change line can invalidate cash reconciliation.
    if (!crop && !fiscal && needsSecondPass(text)) {
      second=true;
      report("Comprobando el total…");
      const retry=await prepare(url,.04,angle);
      const again=await worker.recognize(retry.canvas);
      const change=again.data.text.match(/cambio\s+\d+[.,]\d{2}\b/i);
      const cash=again.data.text.match(/\b(?:e?fectivo)\s+\d+[.,]\d{2}\b/i);
      if(change) text+="\n"+(cash ? cash[0]+"\n" : "")+change[0];
    }
    return parseReceipt({text,qr},prefs);
  } catch(error) {
    if(summary)return summary;
    throw error;
  } finally { await worker?.terminate(); }
}
