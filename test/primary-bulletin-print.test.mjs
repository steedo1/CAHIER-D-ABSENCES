import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createMulticycleFixture, createFixtureRouteLoader } from "./helpers/multicycle-fixture.mjs";
import { CI_PRIMARY_FRENCH_REFERENCE, ciPrimaryFrenchDenominator } from "../src/lib/primary-french-reference-ci.ts";
const require = createRequire(import.meta.url), { chromium } = require("playwright"), { PDFParse } = require("pdf-parse");
const logo = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#06564c"/><text x="50" y="58" text-anchor="middle" fill="white" font-size="28">EPC</text></svg>');
const names = ["Coran (récitation et mémorisation)","Langue arabe","Écriture et dictée","Expression orale","Expression écrite","Mathématiques","Lecture","Histoire","Géographie","Éducation islamique","Sciences","Poème"];
const css = readFileSync("src/components/bulletins/FrancoArabicBulletin.module.css", "utf8") + readFileSync("src/app/admin/bulletins/modeles/print.css", "utf8");
function model(index, annual = false) {
  const common = { cycle: "Primaire", level: "CM1", className: "CM1", year: "2026-2027", period: annual ? "Composition de passage" : "Évaluation de niveau",
    denominator: 10, primarySubjectScores: true, generalAverage: 8, rank: index+1, classSize: 48,
    ...(annual ? { primaryAnnual: { ordinary: ["Composition de décembre", "Composition de février", "Composition d’avril"].map(label => ({ label, average: 7 })),
      ordinaryAverage: 7, passageAverage: 8, annualAverage: 7.67, decision: "ADMIS" } } : {}),
    teacherName: "INSTITUTEUR DE DÉMONSTRATION", directorName: "DIRECTEUR DE DÉMONSTRATION" };
  return { school: { name: "EPC CENTRE D’ÉTUDE ISLAMIQUE DE DIMBOKRO", code: "E020684", logoUrl: logo, isFrancoArabic: true,
    phone: "07 00 00 00 00", email: "ecole@example.invalid", address: "Quartier de démonstration, Dimbokro",
    countryName: "République de Côte d’Ivoire", countryMotto: "Union – Discipline – Travail",
    ministryName: "MINISTÈRE DE L’ÉDUCATION NATIONALE ET DE L’ALPHABÉTISATION", regionalDirection: "DRENA DE DIMBOKRO",
    generalDirectorName: "ADMINISTRATEUR GÉNÉRAL DE DÉMONSTRATION", generalDirectorTitle: "Directeur général" },
    student: { id: `pupil-${index}`, lastName: "ÉLÈVE" + index, firstName: "Prénoms de démonstration", matricule: `TEST-${index}`,
      birthDate: "2015-10-08", birthPlace: "Dimbokro", photoUrl: logo },
    french: { ...common, track: "french", ciPrimaryFrench: true, subjects: CI_PRIMARY_FRENCH_REFERENCE.map(row => {
      const denominator = ciPrimaryFrenchDenominator("CM1", row.code);
      return { id: row.code, name: row.label, denominator, average: denominator*0.8, coefficient: null,
        teacherName: "INSTITUTEUR FRANÇAIS DE DÉMONSTRATION" };
    }) },
    arabic: { ...common, track: "arabic", subjects: names.map((name,i) => ({ id: `arabic-${i}`, name, denominator: i%2?20:50,
      average: (i%2?20:50)*0.8, coefficient: null, teacherName: "INSTITUTEUR ARABE DE DÉMONSTRATION" })) },
  };
}
test("primary bulletins print the school logo and real metadata on one A4 per pupil, including combined teachings", async t => {
  const load = createFixtureRouteLoader(createMulticycleFixture(), null);
  const Component = load("src/components/bulletins/FrancoArabicBulletin.tsx").default;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CLASS_LIST_CHROMIUM_EXECUTABLE || undefined,
    args: ["--no-sandbox", "--disable-gpu", "--no-zygote"] });
  try {
    for (const annual of [false, true]) for (const variant of ["french","arabic","combined"]) await t.test(`${variant}${annual ? "-passage" : ""}`, async () => {
      const html = [0,1].map(index => renderToStaticMarkup(React.createElement(Component, { model: model(index, annual), variant }))).join("");
      const page = await browser.newPage();
      await page.setContent(`<!doctype html><html><meta charset="utf-8"><style>${css}</style><body><div class="fa-report-print-root specialized-print-root">${html}</div></body></html>`);
      await page.waitForFunction(() => [...document.images].every(img => img.complete && img.naturalWidth>0));
      await page.emulateMedia({ media: "print" });
      const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      const parser = new PDFParse({ data: pdf }); const result = await parser.getText(); await parser.destroy();
      if (process.env.PRIMARY_PRINT_OUTPUT) {
        mkdirSync(process.env.PRIMARY_PRINT_OUTPUT, { recursive: true });
        writeFileSync(`${process.env.PRIMARY_PRINT_OUTPUT}/bulletin-${variant}${annual ? "-passage" : ""}.pdf`, pdf);
      }
      if (result.pages.length !== 2) {
        const dimensions = await page.evaluate(() => [...document.querySelectorAll('article.page')].map(article => ({
          articleHeight: Math.round(article.getBoundingClientRect().height),
          elements: [".header", ".identity", ".panels", ".marks", ".primaryAnnual", ".footer"].map(selector => ({
            selector, heights: [...article.querySelectorAll(selector)].map(el => Math.round(el.getBoundingClientRect().height)),
          })),
        })));
        console.warn("A4 overrun measurements", variant, annual, JSON.stringify(dimensions));
      }
      assert.equal(result.pages.length, 2, `${variant}: exactly one A4 per pupil`);
      assert.match(result.text.replace(/\s/g, ""), /DRENADEDIMBOKRO/); assert.match(result.text, /ecole@example.invalid/);
      assert.match(result.text, /Instituteur/); assert.match(result.text, /8,00/);
      assert.equal((result.text.match(/ÉLÈVE\d/g)||[]).length, 2);
      assert.doesNotMatch(result.text, /Coef\./);
      if (annual) {
        assert.match(result.text, /Moyenne générale annuelle/);
        assert.match(result.text, /7,67/);
        assert.match(result.text, /Composition de février/);
        assert.match(result.text, /ADMIS/);
      }
      const overflow = await page.evaluate(() => { const pages = [...document.querySelectorAll('article.page')]; return pages.length !== 2 || pages.some(node => node.getBoundingClientRect().height > 1124); });
      assert.equal(overflow, false, "content stays inside the A4 page");
      assert.equal(result.text.includes("Directeur général"), variant === "combined");
      await page.close();
    });
  } finally { await browser.close(); }
});


test("EPC primary bulletin mobile preview fits screen and A4 print skips incomplete pupils", async () => {
  const load = createFixtureRouteLoader(createMulticycleFixture(), null);
  const Component = load("src/components/bulletins/FrancoArabicBulletin.tsx").default;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CLASS_LIST_CHROMIUM_EXECUTABLE || undefined,
    args: ["--no-sandbox", "--disable-gpu", "--no-zygote"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 840 } });
    const html = [0, 1].map((index) => '<div class="specialized-document ' +
      (index === 0 ? 'specialized-last-printable' : 'specialized-print-excluded') + '">' +
      renderToStaticMarkup(React.createElement(Component, { model: model(index), variant: "french" })) +
      '</div>').join("");
    await page.setContent(`<!doctype html><html><meta charset="utf-8"><style>${css}</style><body style="margin:0;padding:10px">
      <div class="fa-report-print-root specialized-print-root">${html}</div></body></html>`);
    const screen = await page.locator(".specialized-document").first().evaluate(node => ({
      width: node.querySelector("article").getBoundingClientRect().width,
      left: node.querySelector("article").getBoundingClientRect().left,
    }));
    assert.ok(screen.width > 240 && screen.width <= 370, "A4 preview fits a narrow Android screen");
    assert.ok(screen.left >= 0, "A4 starts inside the viewport");
    await page.emulateMedia({ media: "print" });
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    const parser = new PDFParse({ data: pdf }); const report = await parser.getText(); await parser.destroy();
    assert.equal(report.pages.length, 1, "only the ready pupil is printed");
    assert.match(report.text, /ÉLÈVE0/);
    assert.doesNotMatch(report.text, /ÉLÈVE1/);
    await page.close();
  } finally { await browser.close(); }
});


test("EPC CM2: native Arabic subject labels regain French translations and fit on one A4", async () => {
  const load = createFixtureRouteLoader(createMulticycleFixture(), null);
  const Component = load("src/components/bulletins/FrancoArabicBulletin.tsx").default;
  const names = ["Dictée", "Lecture du Coran", "Mémorisation du Coran", "Poème",
    "Unicité divine (Tawhîd)", "التجويد", "التفسير", "الحديث", "الخط", "السيرة",
    "الصرف", "الفقه", "القراءة", "النحو"];
  const browser = await chromium.launch({ headless: true,
    executablePath: process.env.CLASS_LIST_CHROMIUM_EXECUTABLE || undefined,
    args: ["--no-sandbox", "--disable-gpu", "--no-zygote"] });
  try {
    for (const annual of [false, true]) for (const variant of ["arabic", "combined"]) {
      const data = model(0, annual);
      data.arabic.level = "CM2";
      data.arabic.className = "CM2 — Arabe";
      data.arabic.formatNativeArabicSubjectNames = true;
      data.arabic.subjects = names.map((name,i) => ({
        id: `native-${i}`, name, denominator: 10, average: 8, coefficient: null,
        teacherName: `Enseignant fictif ${i % 7 + 1}`,
      }));
      const before = structuredClone(data);
      const html = renderToStaticMarkup(React.createElement(Component, {model: data, variant, directionStampPng: logo}));
      assert.match(html, /Morphologie arabe/);
      assert.match(html, /Hadith \(tradition prophétique\)/);
      assert.match(html, /Grammaire arabe/);
      assert.match(html, /8,00\/10/);
      assert.deepEqual(data, before);
      const other = structuredClone(data);
      other.school.code = "OTHER";
      other.arabic.formatNativeArabicSubjectNames = false;
      assert.doesNotMatch(renderToStaticMarkup(React.createElement(Component, {model: other, variant:"arabic"})), /Morphologie arabe/);
      const page = await browser.newPage();
      await page.setContent(`<!doctype html><html><meta charset="utf-8"><style>${css}</style><body><div class="fa-report-print-root specialized-print-root"><div class="specialized-document specialized-last-printable">${html}</div></div></body></html>`);
      await page.waitForFunction(() => [...document.images].every(img => img.complete && img.naturalWidth > 0));
      await page.emulateMedia({media:"print"});
      const labels = page.locator(".epcNativeSubjects td.subjectCell");
      assert.equal(await labels.count(), 14);
      assert.equal(await page.locator(".nativeFrenchLabel").count(), 9);
      const sizes = await labels.nth(10).evaluate(element => ({
        arabic: parseFloat(getComputedStyle(element.querySelector(":scope > bdi")).fontSize),
        french: parseFloat(getComputedStyle(element).fontSize),
      }));
      assert.ok(sizes.arabic >= (variant === "combined" ? 12 : 13) && sizes.french >= (variant === "combined" ? 10 : 11));
      const pdf = await page.pdf({preferCSSPageSize:true, printBackground:true});
      const parser = new PDFParse({data:pdf}); const report = await parser.getText(); await parser.destroy();
      assert.equal(report.pages.length, 1, "CM2: one A4 sheet even with translations, teachers and signatures");
      assert.match(report.text, /Morphologie arabe/);
      if (process.env.PRIMARY_PRINT_OUTPUT) {
        mkdirSync(process.env.PRIMARY_PRINT_OUTPUT,{recursive:true});
        writeFileSync(`${process.env.PRIMARY_PRINT_OUTPUT}/bulletin-CM2-${variant}${annual ? "-passage" : ""}.pdf`,pdf);
      }
      await page.close();
    }
  } finally { await browser.close(); }
});

test("EPC CP1 and CP2 native translations survive real PDF printing without CM typography flag", async () => {
  const load = createFixtureRouteLoader(createMulticycleFixture(), null);
  const Component = load("src/components/bulletins/FrancoArabicBulletin.tsx").default;
  const data = model(0);
  const subjects = ["الإملاء", "الحساب", "الخط", "Chant", "Coran", "Dessin", "Hadith (tradition prophétique)", "Jurisprudence et croyance (Al-Muslim As-Saghîr)", "Poème"];
  const browser = await chromium.launch({ headless:true, executablePath:process.env.CLASS_LIST_CHROMIUM_EXECUTABLE || undefined,
    args:["--no-sandbox","--disable-gpu","--no-zygote"] });
  try {
    for (const level of ["CP1", "CP2"]) {
      data.arabic.level = level; data.arabic.className = level + " — Arabe";
      data.arabic.formatNativeArabicSubjectNames = false;
      data.arabic.subjects = subjects.map((name, i) => ({id:"cp-"+i,name,coefficient:null,average:8,denominator:10,teacherName:"Enseignant fictif"}));
      for (const variant of ["arabic","combined"]) {
        const html = renderToStaticMarkup(React.createElement(Component,{model:data,variant,directionStampPng:logo}));
        const page = await browser.newPage();
        await page.setContent(`<!doctype html><html><meta charset="utf-8"><style>${css}</style><body><div class="fa-report-print-root specialized-print-root"><div class="specialized-document specialized-last-printable">${html}</div></div></body></html>`);
        await page.waitForFunction(() => [...document.images].every(img => img.complete && img.naturalWidth > 0));
        await page.emulateMedia({media:"print"});
        const translations = page.locator(".nativeFrenchLabel");
        assert.equal(await translations.count(),3);
        assert.deepEqual(await translations.allTextContents(),["(Dictée)","(Calcul)","(Calligraphie)"]);
        assert.equal(await translations.evaluateAll(nodes => nodes.every(n => getComputedStyle(n).display !== "none" && getComputedStyle(n).visibility === "visible")),true);
        const pdf = await page.pdf({preferCSSPageSize:true,printBackground:true});
        const parser = new PDFParse({data:pdf}); const result = await parser.getText(); await parser.destroy();
        assert.equal(result.pages.length,1);
        for (const french of ["Dictée","Calcul","Calligraphie"]) assert.ok(result.text.includes(french), level + " " + variant + ": " + french);
        if (process.env.PRIMARY_PRINT_OUTPUT) {
          mkdirSync(process.env.PRIMARY_PRINT_OUTPUT,{recursive:true});
          writeFileSync(`${process.env.PRIMARY_PRINT_OUTPUT}/bulletin-${level}-${variant}.pdf`,pdf);
        }
        await page.close();
      }
    }
  } finally {await browser.close();}
});
