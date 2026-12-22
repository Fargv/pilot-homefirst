import { copyFile, mkdir } from "node:fs/promises";
await mkdir("public/ocr", {recursive:true});
for (const path of ["tesseract.js/dist/worker.min.js","tesseract.js-core/tesseract-core-lstm.wasm.js","@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz"]) {
  await copyFile("node_modules/"+path,"public/ocr/"+path.split("/").pop());
}
