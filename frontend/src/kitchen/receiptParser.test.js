import test from "node:test";
import assert from "node:assert/strict";
import {parseReceipt,parseQR} from "./receiptParser.js";

const url="https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ValidarQR?nif=A46103834&numserie=X&fecha=28-05-2025&importe=14.11";
test("QR takes precedence and never yields its URL or series",()=>{
  assert.equal(parseQR(url.replace(".es/",".es.example.org/")),null);
  assert.equal(parseQR(url.replace("28-05","31-02")),null);
  const r=parseReceipt({qr:url,text:"TOTAL 99,50"});
  assert.equal(r.amount,"14.11");
  assert.deepEqual(Object.keys(r).sort(),["amount","store"]);
  assert.equal(r.store,"Mercadona");
  assert.ok(!JSON.stringify(r).includes("numserie"));
});
test("Ignore tax totals, loyalty discounts and cash tendered",()=>{
  for(const [text,amount] of [
    ["TOTAL (€) 141\nTOTAL 12,66 1,45","14.11"],
    ["TOTAL REMISE 0,00\nTOTAL A PAYER 149,00","149.00"],
    ["LIDL\nTotal 30,51\nTarjeta 30,51","30.51"],
    ["A PAGAR 43,08 €\nEfectivo 50,00\nCambio 6,92","43.08"],
    ["TOT 8,93\nEFECTIVO 50,00\nCAMBIO 41,01","8.99"],
    ["NUM TOTAL ART. VENDIDOS = 7\nTOTAL IVA 2,67",""]
  ])assert.equal(parseReceipt({text}).amount,amount);
});
test("A receipt returns only the supermarket and total, even for known products",()=>{
  const text="LIDL\n28/05/2025\nPAN 0,90\nLECHE 1,05\nTOTAL 1,95";
  assert.deepEqual(parseReceipt({text},{aliases:{pan:"baguette"}}),{store:"Lidl",amount:"1.95"});
  assert.deepEqual(parseReceipt({text:"PAN 0,90"}),{store:"",amount:""});
});

import { needsSecondPass } from "./receipt.js";
test("Retry missing and extra cents without re-reading well-formed change",()=>{
  for (const value of ["6,9","6,392","6.923"]) assert.ok(needsSecondPass("Cambio "+value+" €"));
  assert.equal(needsSecondPass("Cambio 6,92 €"),false);
  assert.equal(parseReceipt({text:"A PAGAR 43,03 €\nCambio 6,392 €\nfectivo 50,00 €\nCambio 6,92"}).amount,"43.08");
});

import { receiptEvidence, mergeReceiptReads } from "./receiptParser.js";
test("Receipt examples: final amount, not tax, change, loyalty or tendered cash",()=>{
  for(const [text,store,amount] of [
    ["MERCADONA S.A.\nIVA INCLUIDO\nTOTAL (€) 14,11\nENTREGA EFECTIVO 15,00\nDEVOLUCIÓN 0,89\nIVA BASE IMPONIBLE CUOTA\nTOTAL 12,66 1,45","Mercadona","14.11"],
    ["Carrefour\nTOTAL AVANT REMISES 149,00\nTOTAL REMISE 0,00\nTOTAL A PAYER\n149,00\n6 Cartes Bancaires 149,00\nTOTAL DES AVANTAGES DU JOUR 0,00","Carrefour","149.00"],
    ["LIDL\nTotal\n30,51\nTarjeta 30,51","Lidl","30.51"],
    ["ALDI\nA P4GAR 43, 08 €\nEfectivo 50,00 €\nCambio 6,92 €","Aldi","43.08"],
    ["MERCADONA S.A.\nP.V.P. I.V.A. INCLUIDO\nTOTAL EUR 3,79\nEFECTIV. EUR 4,00\nDEVOLUCIÓ EUR 0,21","Mercadona","3.79"],
    ["ALCAMPO\nTOT 14,41\nTARJETA 14,41\nCAMBIO 0,00\nNUM. TOTAL ART. VENDIDOS = 7","Alcampo","14.41"],
    ["ALCAMPO\nTOT 8,99\nEFECTIVO 50,00\nCAMBIO 41,01","Alcampo","8.99"],
    ["LIDL\nT0TAL 1.234,56 EUR\nTARJETA 1.234,56","Lidl","1234.56"],
    ["LIDL\nTOTAL 49,95\nTARJETA 20,00\nEFECTIVO 30,00\nCAMBIO 0,05","Lidl","49.95"],
    ["ALDI\nIVA INCLUIDO\nTOTAL 18,55","Aldi","18.55"],
  ])assert.deepEqual(parseReceipt({text}),{store,amount});
});
test("Disagreeing OCR reads do not silently invent amounts",()=>{
  assert.equal(mergeReceiptReads("LIDL\nTOTAL 30,51","LIDL\nTOTAL 30,81").amount,"");
  assert.equal(mergeReceiptReads("LIDL\nTOTAL 30,51\nTARJETA 30,51","LIDL\nTOTAL 30,81").amount,"30.51");
  assert.equal(mergeReceiptReads("ALDI\nTOTAL 43,08","ALDI\nA PAGAR 43,08").amount,"43.08");
  assert.equal(receiptEvidence("TOTAL ARTICULOS 7\nIVA 3,17\nAHORRO TOTAL 2,12").amount,null);
});

import { enhanceReceiptPixels } from "./receipt.js";
test("Local contrast preserves white receipt paper and dark print",()=>{
  const width=80,height=80;
  const pixels=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=4*(y*width+x);
    const value=(x===40 && y>20 && y<60) ? 45 : 160+Math.round(x/2);
    pixels.set([value,value,value,255],i);
  }
  enhanceReceiptPixels(pixels,width,height);
  assert.ok(pixels[4*(10*width+10)]>200,"paper must not turn black");
  assert.ok(pixels[4*(40*width+40)]<100,"dark text remains legible");
  assert.equal(pixels[4*(40*width+40)+3],255);
});

test("New receipt layouts: purchase totals, article counts, coupons and OCR distortions",()=>{
  for(const [text,store,amount] of [
    ["EL CORTE INGLES SA\nTOTAL COMPRA 8,95\nEFECTIVO 20,00\nCAMBIO EFECTIVO 11,05\nTOTAL COBRADO 8,95","El Corte Inglés","8.95"],
    ["DIA\nTOTAL A PAGAR EUROS 28.47\nEFECTIVO 28.47\nCAMBIO 0,00\nAhorro 1.65","Dia","28.47"],
    ["Carrefour\n6 ART. TOTAAL 10,72\nCASH 10,75\nTERUG 0,03","Carrefour","10.72"],
    ["Carrefour\nTOTAL ALIMENTATRE 3.97€\nTOTAL NON ALINENTATRE 3.75€\nSous-TOTAL 7.72€\n3 ARTICLE(S) — TOTAL A PAVER 7.72\nESPECES EUR 10.00€\nVotre Monnate -2.28€","Carrefour","7.72"],
    ["LIDL\nTota] 54,30\nTarjeta 54,30","Lidl","54.30"],
    ["Carrefour\n18 ART. TOT, COMPRA : 28,02\nPAGADO Vale Dto 1,00\nPAGADO 24,16","Carrefour","28.02"],
    ["LA PLAZA DE DIA\nTOTAL COMPRA 1,87\nTOTAL A PAGAR EUROS 1.87\nEFECTIVO 1,90\nCAMBIO 0.03","Dia","1.87"],
    ["ALDI\n4 PAGAR 43,08 €\n-fectivo 50,00 €\n-ambio 6,92 €","Aldi","43.08"],
    ["ALDI\nA PAGAR 20,52","Aldi","20.52"],
    ["AHORRAMAS S.A. A28600278\nTOTAL 14 Tr 22,35€\nTarjeta 22,35\nTOTAL ENTREGADO EUR 22,35\nCAMBIO EUR 0,00","Ahorramas","22.35"],
    ["EROSKI\nA pagar 032","Eroski",""],
  ])assert.deepEqual(parseReceipt({text}),{store,amount});
});
