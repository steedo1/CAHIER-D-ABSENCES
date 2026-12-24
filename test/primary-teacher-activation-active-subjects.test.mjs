import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const route=readFileSync(new URL('../src/app/api/admin/primary-class-teachers/activate/route.ts',import.meta.url),'utf8');
// Evaluate the actual assignment-selection block against a scoped fictitious query builder.
// Strip its two TypeScript assertions so no framework or database connection is needed.
const start=route.indexOf('  let subjectSource =');
const stop=route.indexOf('  if (!subjectIds.length)',start);
assert.ok(start>=0 && stop>start);
const block=route.slice(start,stop).replaceAll(' as Array<{ subject_id: string }>','');
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const resolve=new AsyncFunction('service','institutionId','classId','oldAssignments','NextResponse',block+'\nreturn subjectIds;');
const fixture=[
 {institution_id:'EPC',class_id:'CM1_AR',subject_id:'AR1',end_date:null},
 {institution_id:'EPC',class_id:'CM1_AR',subject_id:'AR2',end_date:null},
 {institution_id:'EPC',class_id:'CM1_AR',subject_id:'AR1',end_date:null},
 {institution_id:'EPC',class_id:'CM1_AR',subject_id:'obsolete',end_date:'2026-11-01'},
 {institution_id:'EPC',class_id:'CM1_FR',subject_id:'French',end_date:null},
 {institution_id:'OTHER',class_id:'CM1_AR',subject_id:'foreign',end_date:null},
];
const NextResponse={json:(body, opts)=>({body, ...opts})};
function service(rows, calls, failActive=false) {
  return {
    from(table) {
      assert.equal(table,'class_teachers');
      let result=rows; let active=false; let ordered=false;
      const q={
        select(){return q;},
        eq(col,val){result=result.filter(x=>x[col]===val);return q;},
        is(col,val){active=true;result=result.filter(x=>x[col]===val);return q;},
        order(){ordered=true;return q;},limit(){return q;},
        then(callback){calls.push({active,ordered}); return Promise.resolve(callback({data:result,error:active && failActive ? {message:"lookup failed"} : null}));}
      };
      return q;
    }
  }
}
test('unlinked Arabic master receives active subjects from selected class only, not stale or other class', async()=>{
  const calls=[];
  assert.deepEqual(await resolve(service(fixture,calls),'EPC','CM1_AR',[],NextResponse),['AR1','AR2']);
  assert.deepEqual(calls,[{active:true,ordered:false}]);
});
test('existing head teacher active subjects take priority',async()=>{
  const calls=[];
  assert.deepEqual(await resolve(service(fixture,calls),'EPC','CM1_AR',[{subject_id:'assigned'}],NextResponse),['assigned']);
  assert.deepEqual(calls,[]);
});
test('archive fallback only when no active subjects, remains class/institution scoped',async()=>{
  const calls=[];
  const rows=fixture.filter(r=>r.end_date!==null || r.class_id!=='CM1_AR' || r.institution_id!=='EPC');
  assert.deepEqual(await resolve(service(rows,calls),'EPC','CM1_AR',[],NextResponse),['obsolete']);
  assert.deepEqual(calls,[{active:true,ordered:false},{active:false,ordered:true}]);
});

test('active lookup failure stops activation rather than silently restoring archived subjects',async()=>{
  const calls=[];
  const result=await resolve(service(fixture,calls,true),'EPC','CM1_AR',[],NextResponse);
  assert.equal(result.status,500);
  assert.deepEqual(calls,[{active:true,ordered:false}]);
});
const insertStart=route.indexOf('  const { data: existingAssignments, error: existingAssignmentsError }');
const insertStop=route.indexOf('  const { error: linkedError }',insertStart);
assert.ok(insertStart>=0 && insertStop>insertStart);
const insertMissing=new AsyncFunction('service','institutionId','classId','uid','subjectIds','NextResponse',route.slice(insertStart,insertStop)+'\nreturn missingSubjectIds;');
test('existing master activation is idempotent, inserts only missing active links and fails closed on lookup error',async()=>{
  const writes=[];
  const rows=[
    {institution_id:'EPC',class_id:'CM1_AR',teacher_id:'existing',subject_id:'AR1',end_date:null,start_date:'2026-09-01'},
    {institution_id:'EPC',class_id:'CM1_AR',teacher_id:'another',subject_id:'AR2',end_date:null},
    {institution_id:'EPC',class_id:'CM1_FR',teacher_id:'existing',subject_id:'AR2',end_date:null},
    {institution_id:'OTHER',class_id:'CM1_AR',teacher_id:'existing',subject_id:'AR2',end_date:null},
    {institution_id:'EPC',class_id:'CM1_AR',teacher_id:'existing',subject_id:'AR2',end_date:'2026-11-01'},
  ];
  function mock(fail=false) {
    return {from(table){
      assert.equal(table,'class_teachers');
      let selected=rows;
      const q={select(){return q;},eq(col,val){selected=selected.filter(x=>x[col]===val);return q;},is(col,val){selected=selected.filter(x=>x[col]===val);return q;},
        then(callback){return Promise.resolve(callback({data:selected,error:fail?{message:'failed'}:null}));},
        async upsert(newRows,opts){writes.push(...newRows);rows.push(...newRows);return {error:null};}
      };return q;
    }};
  }
  assert.deepEqual(await insertMissing(mock(),'EPC','CM1_AR','existing',['AR1','AR2'],NextResponse),['AR2']);
  assert.equal(writes.length,1);
  assert.deepEqual({...writes[0],start_date:'date'},{institution_id:'EPC',class_id:'CM1_AR',subject_id:'AR2',teacher_id:'existing',start_date:'date',end_date:null});
  assert.equal(rows[0].start_date,'2026-09-01');
  assert.deepEqual(await insertMissing(mock(),'EPC','CM1_AR','existing',['AR1','AR2'],NextResponse),[]);
  assert.equal(writes.length,1);
  const blocked=await insertMissing(mock(true),'EPC','CM1_AR','existing',['AR1','AR2'],NextResponse);
  assert.equal(blocked.status,500);
  assert.equal(writes.length,1);
});
