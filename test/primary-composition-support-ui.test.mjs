import test from "node:test";
import assert from "node:assert/strict";
import {build} from "esbuild";
import {Window} from "happy-dom";
const built=await build({stdin:{contents:`import React from "react";import{createRoot}from"react-dom/client";import Page from"./src/app/admin/classes/moyennes-compositions/[id]/page";createRoot(document.getElementById("root")).render(<Page/>);`,resolveDir:process.cwd(),loader:"tsx"},
 bundle:true,write:false,jsx:"automatic",format:"iife",define:{"process.env.NODE_ENV":'"production"'},
 plugins:[{name:"navigation",setup(b){b.onResolve({filter:/^next\/navigation$/},()=>({path:"navigation",namespace:"fixture"}));b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:'export const useParams=()=>({id:"fixture"});export const useSearchParams=()=>new URLSearchParams({academic_year:"2026-2027"});'}));}}]});
test("direction report defaults to latest official, filter/race/print",async()=>{
 const w=new Window({url:"https://fixture.invalid/admin/classes/moyennes-compositions/fixture?academic_year=2026-2027"});
 const choices={classLabel:"CP1",year:"2026-2027",institution:"École de démonstration",tracks:["french","arabic"],events:[
 {code:"FR",label:"Composition FR",kind:"official",date:"2026-12-10",tracks:["french"]},
 {code:"TEST",label:"Composition interne",kind:"internal",date:"2026-12-15",tracks:["french"]},
 {code:"AR",label:"Composition AR",kind:"official",date:"2026-12-21",tracks:["arabic"]},
 {code:"FUTURE",label:"Composition future",kind:"official",date:"2027-02-22",tracks:["arabic"]}]};
 const rows=[{id:"lo",name:"Moyenne faible",average:4,denominator:10},{id:"hi",name:"Moyenne haute",average:8,denominator:10},{id:"na",name:"Note manquante",average:null,denominator:10}];
 const requests=[];let printed=0;w.print=()=>printed++;
 w.fetch=async(input,options)=>{assert.equal(options.method??"GET","GET");const u=new URL(String(input),w.location);requests.push(u.searchParams.get("event"));if(!u.searchParams.has("event"))return Response.json(choices);
 return Response.json({...choices,assessmentCount:1,unpublishedCount:0,rows:u.searchParams.get("track")==="arabic"?[{id:"ar",name:"Élève arabe",average:0,denominator:10}]:rows});};
 const wait=async f=>{const until=Date.now()+3000;while(!f()&&Date.now()<until)await new Promise(r=>setTimeout(r,15));assert.ok(f(),w.document.body.textContent)};
 try{
 w.document.body.innerHTML='<div id="root"></div>';w.eval(built.outputFiles[0].text);
 await wait(()=>w.document.body.textContent.includes("Moyenne faible"));
 assert.equal(requests.at(-1),"FR");assert.ok(!w.document.body.textContent.includes("Moyenne haute"));assert.match(w.document.body.textContent,/1 non classé/);
 const box=w.document.querySelector('input[type="checkbox"]');box.click();await wait(()=>w.document.body.textContent.includes("Moyenne haute"));
 const sel=w.document.querySelector("select");sel.value="arabic";sel.dispatchEvent(new w.Event("change",{bubbles:true}));
 await wait(()=>w.document.body.textContent.includes("Élève arabe"));assert.equal(requests.at(-1),"AR");assert.ok(!w.document.body.textContent.includes("Composition future"));assert.ok(!w.document.body.textContent.includes("Moyenne faible"));
 [...w.document.querySelectorAll("button")].find(b=>b.textContent.includes("Imprimer")).click();assert.equal(printed,1);
 }finally{await w.happyDOM.close();}
});
