import test from "node:test";
import assert from "node:assert/strict";
import {compositionSupportRows,verifiedCompositionMean} from "../src/lib/primary-composition-support";
test("strict readiness, legitimate zero, no guessed denominator",()=>{
 assert.deepEqual(verifiedCompositionMean({generalAverage:0,denominator:10},true,[]),{average:0,denominator:10});
 for(const [a,d,ready,problems] of [[null,10,true,[]],[4,10,false,[]],[4,10,true,["missing"]],[4,0,true,[]],[11,10,true,[]],["3",10,true,[]]] as const)
 assert.equal(verifiedCompositionMean({generalAverage:a,denominator:d},ready,problems).average,null);
});
test("normalized weak threshold, exact boundary, equal ratios, missing",()=>{
 const rows=[{id:"1",name:"Zulu",average:4,denominator:10},{id:"2",name:"Alpha",average:8,denominator:20},{id:"3",name:"Zero",average:0,denominator:10},{id:"4",name:"Boundary",average:5,denominator:10},{id:"5",name:"Missing",average:null,denominator:10}];
 const r=compositionSupportRows(rows,50,true);
 assert.equal(r.missing,1);assert.equal(r.evaluated,4);assert.equal(r.weak,3);
 assert.deepEqual(r.rows.map(x=>x.id),["3","2","1"]);
 assert.deepEqual(compositionSupportRows(rows,50,false).rows.map(x=>x.id),["3","2","1","4"]);
});
