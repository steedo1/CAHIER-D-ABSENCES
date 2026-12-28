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

test("provisional PDF respects selected columns, including results without notes", async () => {
  const originalFetch = globalThis.fetch;
  const font = await readFile(new URL("../public/card-fonts/DejaVuSans.ttf", import.meta.url));
  globalThis.fetch = async () => new Response(font);
  try {
    for (const provisional of [false,true]) {
      const columns = [{label:"N°",kind:"col-no"},{label:"Matricule",kind:"col-matricule"},{label:"Nom et prénoms",kind:"col-name"},{label:"Aff.",kind:"col-affect"},{label:"Né(e) le",kind:"col-date"},{label:"Sexe",kind:"col-sex"},{label:"MOY.",kind:"col-average"},{label:"RANG",kind:"col-rank"}];
      const rows = Array.from({length:29}, (_,i)=>[String(i+1),"1234567A","ÉLÈVE"+String(i+1).padStart(3,"0")+" MARIE CHRISTIANE","A","06/12/2011","F","",""]);
      const blob = await downloadClassListBlob({school:"Collège de démonstration",classLabel:"6e1",year:"2026-2027",staff:["Éducateur : Démonstration"],columns,rows,landscape:false,provisional});
      const parser = new PDFParse({data:new Uint8Array(await blob.arrayBuffer())});
      try {
        const {pages,text} = await parser.getText();
        assert.equal(pages.length,1);
        assert.match(text,provisional ? /LISTE PROVISOIRE/ : /LISTE DE CLASSE/);
        assert.match(text,/Matricule/); assert.match(text,/MOY\./); assert.match(text,/RANG/);
        assert.doesNotMatch(text,/\bN1\b|\bRed\b/);
        assert.equal((text.match(/ÉLÈVE\d{3}/g)||[]).length,29);
      } finally { await parser.destroy(); }
    }
  } finally { globalThis.fetch = originalFetch; }
});

test("wide primary writing PDF: two subject panels, 24 pupils, no lost columns", async () => {
  const originalFetch = globalThis.fetch;
  const font = await readFile(new URL("../public/card-fonts/DejaVuSans.ttf", import.meta.url));
  globalThis.fetch = async () => new Response(font);
  try {
    const identity = [{label:"N°",kind:"col-no"},{label:"Matricule",kind:"col-matricule"},{label:"Nom et prénoms",kind:"col-name"},{label:"Aff.",kind:"col-affect"},{label:"Né le",kind:"col-date"},{label:"Sexe",kind:"col-sex"},{label:"Red",kind:"col-red"}];
    const sections = [10,9].map((count, group) => ({
      columns: [...identity, ...Array.from({length:count}, (_, i) => ({label:"M"+(group*10+i+1)+" /10", kind:"col-note"}))],
      rows: Array.from({length:24}, (_,i)=>[String(i+1),"TEST"+i,"ÉLÈVE"+String(i+1).padStart(3,"0")+" KOUADIO MARIE","NA","06/12/2011","F","",...Array(count).fill("")])
    }));
    const blob = await downloadClassListBlob({school:"École de démonstration",classLabel:"CM2",year:"2026-2027",staff:[],...sections[0],sections,landscape:true,writing:true});
    const parser = new PDFParse({data:new Uint8Array(await blob.arrayBuffer())});
    try {
      const {pages,text} = await parser.getText();
      assert.equal(pages.length,4);
      assert.equal((text.match(/ÉLÈVE\d{3}/g)||[]).length,48);
      for (const [i,page] of pages.entries()) {
        assert.match(page.text, new RegExp("Volet "+(i<2?"1":"2")+"/2"));
        assert.match(page.text, /Nom et prénoms/);
        assert.match(page.text, i<2 ? /M10/ : /M19/);
      }
    } finally { await parser.destroy(); }
  } finally { globalThis.fetch = originalFetch; }
});
