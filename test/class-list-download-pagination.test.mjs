import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PDFParse } from "pdf-parse";
import { downloadClassListBlob } from "../src/lib/class-list-download.ts";

test("real PDF: 29/30 students and headings on the same A4 page, in both orientations", async () => {
  const originalFetch = globalThis.fetch;
  const font = await readFile(new URL("../public/card-fonts/DejaVuSans.ttf", import.meta.url));
  globalThis.fetch = async () => new Response(font);
  try {
    for (const landscape of [false, true]) {
      for (const count of [29, 30, 65]) {
        const columns = [{label:"N°",kind:"col-no"},{label:"Nom et prénoms",kind:"col-name"},
          ...Array.from({length:7}, (_,i)=>({label:"N"+(i+1),kind:"col-note"})),
          {label:"MOY.",kind:"col-average"},{label:"RANG",kind:"col-rank"}];
        const rows = Array.from({length:count}, (_,i)=>[String(i+1), "ÉLÈVE"+String(i+1).padStart(3,"0")+" KOUADIO MARIE CHRISTIANE", ...Array(9).fill("")]);
        const blob = await downloadClassListBlob({school:"Collège privé Démonstration",classLabel:"6e1",year:"2026-2027",staff:["Professeur principal : Démonstration"],columns,rows,landscape});
        const parser = new PDFParse({data:new Uint8Array(await blob.arrayBuffer())});
        try {
          const {pages,text} = await parser.getText();
          if(count<=30) assert.equal(pages.length,1, "29/30 pupils must fit one page");
          assert.equal((text.match(/ÉLÈVE\d{3}/g)||[]).length,count);
          for(const p of pages) {
            assert.match(p.text,/Nom et prénoms/);
            assert.match(p.text,/ÉLÈVE\d{3}/);
            assert.match(p.text,/RANG/);
          }
        } finally { await parser.destroy(); }
      }
    }
  } finally { globalThis.fetch = originalFetch; }
});
