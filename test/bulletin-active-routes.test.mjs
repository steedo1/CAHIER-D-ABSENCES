import assert from "node:assert/strict";
import test from "node:test";
import { Window } from "happy-dom";

import { bulletinRoutes, loadBulletinPage, bulletinProps, renderBulletin } from "./helpers/bulletin-page-fixture.mjs";

function cells(document, name) {
  const row = [...document.querySelectorAll(".discipline-table tbody tr")].find(row => row.cells[0]?.textContent.trim() === name);
  assert.ok(row, `Missing rendered row: ${name}`);
  return [...row.cells].map(c => c.textContent.trim().replace(/(\d)\.(\d)/g, "$1,$2"));
}
for (const route of bulletinRoutes) {
  test(`${route}: real rendered cells, NC, zero, JSON numbers and totals`, () => {
    for (const [grades, coeff, points, frAvg, appreciation] of [
      [[14, 7, 7], 16, 193, "9,33", "Faible"],
      [["14.00", "7.00", "7.00"], 16, 193, "9,33", "Faible"],
      [[14, 7, null], 15, 186, "10,50", "Non classé"],
      [[14, 7, 0], 16, 186, "7,00", "Blâme"],
      [[14, null, null], 14, 179, "14,00", "Non classé"],
      [[null, null, null], 13, 165, "NC", "Non classé"],
    ]) {
      const props = bulletinProps(grades);
      const before = JSON.stringify(props);
      const win = new Window(); win.document.body.innerHTML = renderBulletin(route, props);
      assert.equal(JSON.stringify(props), before, "render never mutates the API payload");
      const totals = cells(win.document, "TOTAUX :");
      assert.equal(totals[2], String(coeff));
      assert.equal(totals[3], `${points},00`);
      assert.equal(cells(win.document, "Français")[1], frAvg);
      assert.equal(cells(win.document, "Composition française")[5], grades[0] === null ? "Non classé" : "Bien");
      assert.equal(cells(win.document, "Orthographe-Grammaire")[5], appreciation);
      assert.equal(cells(win.document, "Anglais")[5], "Assez bien");
      assert.equal(cells(win.document, "EPS")[5], "Non classé");
      assert.ok(["1", "—"].includes(cells(win.document, "EPS")[2]), "NC coefficient is informational or omitted, never added to totals");
      assert.equal(cells(win.document, "Orthographe-Grammaire")[4], grades[2] === null ? "NC" : "3e");
      assert.equal(cells(win.document, "Conduite")[3], "15,00");
      win.close();
    }
  });
  test(`${route}: existing API conduct is displayed and counted only once; CSCA components excluded`, () => {
    const props = bulletinProps();
    props.institution.institution_name = "CSCA Aboisso";
    props.conduct.discipline_final_avg20 = 13.5;
    props.subjects.push({ subject_id: "conduct", subject_name: "Conduite", coeff_bulletin: 1, include_in_average: true });
    props.item.per_subject.push({ subject_id: "conduct", avg20: 15 });
    for (const name of ["Latin", "Religion"]) {
      props.subjects.push({ subject_id: name, subject_name: name, coeff_bulletin: 1, include_in_average: false, is_conduct_component_only: true });
      props.item.per_subject.push({ subject_id: name, avg20: 18 });
    }
    const win = new Window(); win.document.body.innerHTML = renderBulletin(route, props);
    const rows = [...win.document.querySelectorAll(".discipline-table tbody tr")];
    const labels = rows.map(r => r.cells[0]?.textContent.trim());
    assert.equal(labels.filter(name => name === "Conduite").length, 1);
    assert.deepEqual(labels.slice(-5), ["Latin", "Religion", "Discipline", "Conduite", "TOTAUX :"]);
    assert.deepEqual(cells(win.document, "Discipline").slice(1, 4), ["13,50", "—", "—"]);
    assert.equal(cells(win.document, "Conduite")[3], "15,00");
    assert.deepEqual(cells(win.document, "TOTAUX :").slice(2, 4), ["16", "193,00"]);
    assert.equal(cells(win.document, "Latin")[3], "—");
    assert.equal(cells(win.document, "Religion")[3], "—");
    win.close();
  });
  test(`${route}: CSCA conduct block stays consecutive even when components belong to distinct groups`, () => {
    const props = bulletinProps();
    props.institution.institution_name = "CSCA Aboisso";
    props.conduct.discipline_final_avg20 = 0;
    for (const name of ["Latin", "Religion"]) {
      props.subjects.push({ subject_id: name, subject_name: name, coeff_bulletin: 1, include_in_average: false, is_conduct_component_only: true });
      props.item.per_subject.push({ subject_id: name, avg20: 18 });
    }
    const group = (id, label, ids) => ({ id, code: id, label, short_label: label, is_active: true,
      items: ids.map(subject_id => ({ subject_id, subject_coeff_override: null })) });
    props.subjectGroups = [group("lettres","Lettres",["en","Latin","fr"]), group("autres","Autres",["Religion","edhc"])];
    const win = new Window(); win.document.body.innerHTML = renderBulletin(route, props);
    const labels = [...win.document.querySelectorAll(".discipline-table tbody tr")].map(r => r.cells[0]?.textContent.trim());
    assert.deepEqual(labels.slice(-5), ["Latin","Religion","Discipline","Conduite","TOTAUX :"]);
    assert.equal(cells(win.document, "Discipline")[1], "0,00");
    assert.deepEqual(cells(win.document, "TOTAUX :").slice(2, 4), ["16", "193,00"]);
    win.close();
  });
  test(`${route}: printed A1 series and individual coefficient override`, () => {
    const props = bulletinProps();
    props.item.official_track_code = "tleA1";
    props.classInfo.label = "TA";
    props.item.per_subject.find(s => s.subject_id === "ma").coeff_bulletin = 4;
    const win = new Window(); win.document.body.innerHTML = renderBulletin(route, props);
    assert.match(win.document.body.textContent, /Série\s*:\s*A1/);
    assert.equal(cells(win.document, "Mathématiques")[2], "4");
    win.close();
  });
  test(`${route}: CSCA official bulletin values survive unavailable secondary conduct request`, () => {
    const props = bulletinProps();
    props.institution.institution_name = "CSCA Aboisso";
    props.conduct = null;
    props.item.discipline_avg = 10;
    props.item.conduct_avg = 12;
    for (const [name, avg] of [["Latin", null], ["Religion", 14]]) {
      props.subjects.push({subject_id:name, subject_name:name, coeff_bulletin:1, include_in_average:false, is_conduct_component_only:true});
      props.item.per_subject.push({subject_id:name, avg20:avg});
    }
    const win = new Window(); win.document.body.innerHTML = renderBulletin(route, props);
    assert.deepEqual(cells(win.document,"Discipline").slice(1,4), ["10,00","—","—"]);
    assert.deepEqual(cells(win.document,"Conduite").slice(1,4), ["12,00","1","12,00"]);
    const labels = [...win.document.querySelectorAll(".discipline-table tbody tr")].map(r=>r.cells[0]?.textContent.trim());
    assert.deepEqual(labels.slice(-5), ["Latin","Religion","Discipline","Conduite","TOTAUX :"]);
    props.item.discipline_avg = null;
    props.item.conduct_avg = 14;
    win.document.body.innerHTML = renderBulletin(route, props);
    assert.equal(cells(win.document,"Discipline")[1], "NC");
    assert.deepEqual(cells(win.document,"Conduite").slice(1,4), ["14,00","1","14,00"]);
    props.item.conduct_avg = 0;
    win.document.body.innerHTML = renderBulletin(route, props);
    assert.deepEqual(cells(win.document,"Conduite").slice(1,4), ["0,00","1","0,00"]);
    win.close();
  });
  test(`${route}: separate A1 and A2 rankings and printed statistics`, () => {
    const props = bulletinProps();
    const items = [["1ereA1", 12],["1ereA2", 16],["1ereA1", 10],["1ereA2",16],["1ereA2",null]].map(([ranking_series,general_avg],i)=>({
      ...structuredClone(props.item),student_id:"series-"+i,ranking_series,official_track_code:ranking_series,general_avg
    }));
    const result = loadBulletinPage(route).computeRanksAndStats({items});
    const byId = new Map(result.items.map(it => [it.student_id,it]));
    assert.deepEqual(items.map(it=>byId.get(it.student_id).rank),[1,1,2,1,null]);
    assert.deepEqual(items.map(it=>byId.get(it.student_id).series_effectif),[2,3,2,3,3]);
    assert.equal(byId.get("series-0").series_stats.classAvg,11);
    assert.equal(byId.get("series-1").series_stats.classAvg,16);
    props.item = byId.get("series-0"); props.total=5;
    const win=new Window();win.document.body.innerHTML=renderBulletin(route,props);
    assert.match(win.document.body.textContent,/Effectif\s*:\s*2/);
    assert.match(win.document.body.textContent,/Rang\s*:\s*1(?:er|e)?\s*\/\s*2/);
    assert.doesNotMatch(win.document.body.textContent,/Rang\s*:\s*1(?:er|e)?\s*\/\s*5/);
    win.close();
  });
  test(`${route}: non-followed LV2 row disappears entirely only at CSCA`, () => {
    const props=bulletinProps();
    props.institution.institution_name="CSCA Aboisso";
    props.subjects.push({subject_id:"de",subject_name:"Allemand",coeff_bulletin:3,include_in_average:true});
    props.item.per_subject.push({subject_id:"de",avg20:null,not_followed:true,teacher_name:"PROF TÉMOIN"});
    const win=new Window();win.document.body.innerHTML=renderBulletin(route,props);
    assert.equal([...win.document.querySelectorAll(".discipline-table tbody tr")].some(row=>row.cells[0]?.textContent.trim()==="Allemand"),false);
    assert.doesNotMatch(win.document.body.textContent,/PROF TÉMOIN/);
    assert.ok(win.document.querySelector("tr.csca-conduct-row"));
    props.item.per_subject.find(s=>s.subject_id==="de").not_followed=false;
    win.document.body.innerHTML=renderBulletin(route,props);
    assert.equal(cells(win.document,"Allemand")[1],"NC");
    assert.equal(cells(win.document,"Allemand")[2],"3");
    assert.equal(cells(win.document,"Allemand")[6],"PROF TÉMOIN");
    win.close();
  });
  test(`${route}: CSCA educator from official assignment overrides ordinary conduct teacher and missing secondary response`, () => {
    const props = bulletinProps();
    props.institution.institution_name = "CSCA Aboisso";
    props.conduct = null;
    props.item.discipline_avg = 10;
    props.item.conduct_avg = 12;
    props.item.conduct_teacher_name = "M. AYI KOUAME FELIX";
    props.subjects.push({subject_id:"conduct",subject_name:"Conduite",coeff_bulletin:1,include_in_average:true});
    props.item.per_subject.push({subject_id:"conduct",avg20:12,teacher_name:"ANCIEN PROF"});
    const win = new Window(); win.document.body.innerHTML=renderBulletin(route,props);
    assert.equal(cells(win.document,"Discipline")[6],"M. AYI KOUAME FELIX");
    assert.equal(cells(win.document,"Conduite")[6],"M. AYI KOUAME FELIX");
    win.close();
  });
  test(`${route}: actual rank enrichment keeps ties, zero, NC and component ranks`, () => {
    const props = bulletinProps();
    const input = { items: [12.06, "12.06", 0, null].map((general_avg, i) => ({ ...structuredClone(props.item), student_id: `p-${i}`, general_avg })) };
    const result = loadBulletinPage(route).computeRanksAndStats(input);
    assert.deepEqual(result.items.map(i => i.rank), [1, 1, 3, null]);
  });
}

for (const route of bulletinRoutes) {
  test(`${route}: date de signature visible dans le visa de direction`, () => {
    const props = bulletinProps();
    const win = new Window();
    try {
      win.document.body.innerHTML = renderBulletin(route, { ...props, directionSignatureDate: "2026-12-19" });
      const visa = win.document.querySelector(".head-visa-card");
      assert.ok(visa, "direction visa present");
      assert.match(visa.textContent, /Date de signature\s*:\s*19\/12\/2026/);
      win.document.body.innerHTML = renderBulletin(route, props);
      const today = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Abidjan", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      assert.ok(win.document.querySelector(".head-visa-card").textContent.includes(today), "automatic date without manual entry");
      win.document.body.innerHTML = renderBulletin(route, { ...props, item: { ...props.item, official_issued_at: "2026-12-04T23:30:00Z" } });
      assert.match(win.document.querySelector(".head-visa-card").textContent, /Date de signature\s*:\s*04\/12\/2026/);
    } finally { win.close(); }
  });
}
