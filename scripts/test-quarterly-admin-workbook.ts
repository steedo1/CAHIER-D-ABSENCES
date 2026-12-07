import assert from "node:assert/strict";
import fs from "node:fs";
import {buildAdministrativeCells,fillQuarterlyAdministrativeWorkbook} from "../src/lib/quarterly-admin-workbook";
import {unzipTemplate} from "../src/lib/quarterly-template-zip";
import type {ReportClass} from "../src/lib/quarterly-report";
const data:ReportClass[]=[
 {id:"a",label:"6e 1",promotion:"6ème",cycle:"1er cycle",templateLevel:"6",students:[{average:12,gender:"F",assigned:true,age:11,nationalityIvory:true,repeater:false},{average:0,gender:"M",assigned:false,age:12,nationalityIvory:false,repeater:true},{average:null,gender:"F",assigned:true,age:11,nationalityIvory:true,repeater:false}]},
 {id:"b",label:"6e 2",promotion:"6ème",cycle:"1er cycle",templateLevel:"6",students:[{average:8.5,gender:"M",assigned:true,age:13,nationalityIvory:true,repeater:false}]}
];
const c=buildAdministrativeCells(data);
assert.equal(c[2].G13,4);assert.equal(c[3].E15,4);assert.equal(c[3].H15,3);assert.equal(c[3].K15,1);assert.equal(c[3].X15,6.83);
assert.equal(c[3].N15,1);assert.equal(c[3].R15,1);assert.equal(c[3].V15,1);
assert.equal(c[3].E41,3);assert.equal(c[3].E66,1);
assert.equal(c[3].X27,6.83);assert.equal(c[4].E29,2);assert.equal(c[5].T15,4);assert.equal(c[8].W11,4);
const unknown=[{...data[0],students:[{average:null,gender:"" as const,assigned:null,age:null,repeater:null,nationalityIvory:null}]}];
const u=buildAdministrativeCells(unknown);assert.equal(u[2].G13,1);assert.equal(u[2].E13,null);assert.equal(u[2].J13,null);assert.equal(u[3].H15,0);assert.equal(u[3].K15,1);assert.equal(u[3].X15,null);
assert.throws(()=>buildAdministrativeCells([{...data[0],templateLevel:"1C"}]),/UNSUPPORTED_LEVELS/);
const template=fs.readFileSync("src/templates/desps/rapport_trimestriel.xlsx");
const before=unzipTemplate(template);const result=fillQuarterlyAdministrativeWorkbook(template,data,{name:"École & test",year:"2026-2027",term:2});
const after=unzipTemplate(result);assert.equal(after.length,before.length);
const get=(a:typeof before,name:string)=>a.find(e=>e.name===name)!.raw.toString("utf8");
assert.equal(get(after,"xl/styles.xml"),get(before,"xl/styles.xml"));
for(let i=1;i<=9;i++){const name="xl/worksheets/sheet"+i+".xml";assert.deepEqual(get(after,name).match(/<mergeCells[\s\S]*?<\/mergeCells>/g),get(before,name).match(/<mergeCells[\s\S]*?<\/mergeCells>/g));}
assert.match(get(after,"xl/drawings/drawing1.xml"),/École &amp; test/);assert.doesNotMatch(get(after,"xl/drawings/drawing1.xml"),/__MC_/);assert.match(get(after,"xl/sharedStrings.xml"),/DEUXIEME TRIMESTRE/);
assert.match(get(after,"xl/worksheets/sheet3.xml"),/<c r="X15"[^>]*><v>6.83<\/v><\/c>/);
console.log("quarterly administrative workbook: OK");
