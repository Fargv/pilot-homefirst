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
