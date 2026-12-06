import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { startClassListFixture } from "./class-list-print-server.mjs";
import { chromium } from "playwright";
import { PDFParse } from "pdf-parse";

test("unified settings, provisional document, results-only PDF and preferences", async () => {
  const {server,url} = await startClassListFixture();
  const browser = await chromium.launch({headless:true,args:["--no-sandbox"]}).catch(async error => { await new Promise(resolve=>server.close(resolve)); throw error; });
  try {
    const page = await browser.newPage({viewport:{width:1200,height:900},acceptDownloads:true});
    await page.goto(url+"?count=29");
    await page.getByRole("radio",{name:"Liste provisoire",exact:true}).check();
    await page.getByLabel("Nombre de notes").selectOption("0");
    await page.getByRole("checkbox",{name:"Redoublant"}).uncheck();
    await page.getByRole("checkbox",{name:"Moyenne"}).check();
    await page.getByRole("checkbox",{name:"Rang"}).check();
    assert.match(await page.locator(".list-title").first().innerText(),/LISTE PROVISOIRE/);
    assert.deepEqual(await page.locator(".roster-table thead th").allTextContents(),["N°","Matricule","Nom et prénoms","Aff.","Né(e) le","Sexe","MOY.","RANG"]);
    await page.getByRole("button",{name:"Imprimer la liste"}).click();
    assert.equal(await page.evaluate(()=>window.__printCalls),1);
    await page.evaluate(()=>window.dispatchEvent(new Event("beforeprint")));
    assert.match(await page.locator(".list-title").first().innerText(),/LISTE PROVISOIRE/);
    await page.evaluate(()=>window.dispatchEvent(new Event("afterprint")));
    const [download] = await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Télécharger le PDF"}).click()]);
    assert.match(download.suggestedFilename(),/^liste-provisoire-/);
    const parser = new PDFParse({data:new Uint8Array(await readFile(await download.path()))});
    try {
      const {pages,text}=await parser.getText();
      assert.equal(pages.length,1);
      assert.match(text,/LISTE PROVISOIRE/);
      assert.equal((text.match(/ÉLÈVE\d{3}/g)||[]).length,29);
    } finally { await parser.destroy(); }
    await page.reload();
    await page.getByRole("checkbox",{name:"Moyenne"}).waitFor();
    assert.equal(await page.getByLabel("Nombre de notes").inputValue(),"0");
    assert.equal(await page.getByRole("checkbox",{name:"Rang"}).isChecked(),true);
    await page.getByRole("button",{name:"Rétablir les paramètres classiques"}).click();
    assert.equal(await page.getByLabel("Nombre de notes").inputValue(),"4");
    assert.equal(await page.getByRole("checkbox",{name:"Redoublant"}).isChecked(),true);
    assert.equal(await page.getByRole("checkbox",{name:"Moyenne"}).isChecked(),false);
    await page.goto(url+"?primary=1&count=12");
    await page.getByRole("button",{name:"Liste provisoire",exact:true}).waitFor();
    await page.getByRole("button",{name:"Liste de classe",exact:true}).waitFor();
    await page.close();
  } finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
});
