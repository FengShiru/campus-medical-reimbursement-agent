import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {guideQuestions,validateGuideAnswer,guideDiff,guideReadiness,evaluate} from '../public/engine.js';
const db=JSON.parse(readFileSync(new URL('../public/rules.json',import.meta.url)));
const now=new Date('2026-12-04T12:00:00');
const base={campus:'中关村校区',scene:'emergency',hospital:'海淀医院（医联体）',visitDate:'2026-12-01',endDate:'2026-12-01',medicine:'yes',channel:'drop',electronic:'no',fiscal:'yes',checkOver500:'no',specialDrug:'no',expensiveMaterial:'no',isNewStudent:'no'};
const docs=['receipt','detail','prescription','application','diagnosis'].map(type=>({type,reviewed:true,readable:true,group:'S01',amount:['receipt','detail'].includes(type)?'125':''}));
const run=(c=base,d=docs)=>evaluate(c,d,db.hospitals,now);

test('G01 blank application asks only campus and scene without assuming ordinary outpatient',()=>{
 assert.deepEqual(guideQuestions({}),['campus','scene']);assert.ok(run({campus:'',scene:'',hospital:'',channel:''},[]).checks.some(x=>x.id==='R001'&&x.status==='info'));
});
test('G02 known facts are skipped and each group has at most two questions',()=>{
 assert.deepEqual(guideQuestions({campus:'中关村校区',scene:'emergency'}),['hospital','visitDate']);assert.ok(guideQuestions({}).length<=2);
});
test('G03 unknown acknowledged by the student stays unknown in the actual rule check',()=>{
 const c={...base,checkOver500:'unknown'};assert.deepEqual(guideQuestions(c,['checkOver500']),[]);
 assert.ok(run(c).checks.some(x=>x.id==='R043'&&x.status==='info'));
});
test('G04 invalid calendar, future and reversed dates cannot be confirmed',()=>{
 assert.ok(validateGuideAnswer('visitDate','2026-02-30',{},now));assert.ok(validateGuideAnswer('visitDate','2026-12-05',{},now));
 assert.ok(validateGuideAnswer('endDate','2026-12-01',{visitDate:'2026-12-02'},now));assert.equal(validateGuideAnswer('endDate','2026-12-02',{visitDate:'2026-12-01'},now),'');
});
test('G05 blank channel is a missing-information state rather than a silently waived form',()=>{
 assert.ok(run({...base,channel:''}).checks.some(x=>x.id==='R014'&&x.status==='info'));
});
test('G06 unsure is an explicit choice, unknown placeholder is not a confirmed answer',()=>{
 assert.equal(validateGuideAnswer('specialDrug','__unsure__'),'');assert.ok(validateGuideAnswer('specialDrug','unknown'));assert.ok(validateGuideAnswer('hospital','__unsure__'));
});
test('G07 hospitalization does not ask an outpatient medicine question',()=>{
 const keys=guideQuestions({...base,scene:'emergency_inpatient',medicine:'unknown',channel:''});assert.ok(!keys.includes('medicine'));assert.ok(keys.includes('channel'));
});
test('G08 emergency proof contents are prompted after materials are available',()=>{
 assert.ok(guideQuestions({...base,scene:'emergency_inpatient'},[],'materials',docs,db.hospitals).includes('emergencyAdmission'));
});
test('G09 no receipt means no premature fiscal-mark question; confirmed receipt enables it',()=>{
 const c={...base,fiscal:'unknown'};assert.ok(!guideQuestions(c,[],'materials',[],db.hospitals).includes('fiscal'));
 assert.ok(guideQuestions(c,[],'materials',docs,db.hospitals).includes('fiscal'));
});
test('G10 missing prescription resolves only after actual reviewed readable supplement',()=>{
 const missing=run(base,docs.filter(d=>d.type!=='prescription'));
 const unconfirmed=run(base,docs.map(d=>d.type==='prescription'?{...d,reviewed:false}:d));
 assert.ok(unconfirmed.checks.some(x=>x.id==='R027'&&x.status==='missing'));
 const fixed=run();assert.ok(guideDiff(missing,fixed).resolved.includes('药品处方'));
});
test('G11 branch change is no longer applicable, not falsely counted as a resolved document',()=>{
 const before=run({...base,scene:'ordinary'},docs.filter(d=>d.type!=='referral'));
 const diff=guideDiff(before,run());assert.ok(!diff.resolved.includes('转诊单'));assert.ok(diff.noLongerApplicable.includes('转诊单'));
});
test('G12 updated form invalidates export until a fresh check',()=>{
 assert.equal(guideReadiness(base,docs,run(),true).canExport,false);assert.equal(guideReadiness(base,docs,run(),true).state,'stale');
});
test('G13 unconfirmed changed candidate blocks exporting an old snapshot',()=>{
 assert.equal(guideReadiness(base,docs,run(),false,{scene:'inpatient'}).canExport,false);
 assert.equal(guideReadiness(base,docs,run(),false,{scene:'emergency'}).canExport,true);
});
test('G14 uploaded but unreviewed extra materials remain visible as pending',()=>{
 assert.equal(guideReadiness(base,[...docs,{type:'unknown',reviewed:false}],run(),false).state,'materials_pending');
});
test('G15 complete emergency materials still produce a human-review preparation state',()=>{
 const ready=guideReadiness(base,docs,run(),false);assert.equal(ready.state,'human');assert.match(ready.title,/人工确认/);assert.equal(ready.canExport,true);
});
test('G16 no check has run means no export and no implied approval',()=>{
 assert.deepEqual(guideReadiness(base,docs,null,false),{state:'not_checked',title:'尚未运行预检',canExport:false});
});
test('G17 diagnosis is a valid emergency alternative; no medicine still routes to human',()=>{
 assert.ok(run().checks.some(x=>x.id==='R029'&&x.status==='ok'));
 assert.ok(run({...base,medicine:'no'},docs.filter(d=>d.type!=='prescription')).checks.some(x=>x.id==='R027'&&x.status==='human'));
});
test('G18 another campus is a project-scope handoff, not rejection of student benefits',()=>{
 const r=run({...base,campus:'其他校区'});assert.ok(r.checks.some(x=>x.id==='R001'&&x.status==='human'&&x.detail.includes('不代表学校不予报销')));
});
