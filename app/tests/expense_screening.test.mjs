import test from 'node:test';
import assert from 'node:assert/strict';
import {scanExpenseItems,expenseSignals,evaluate} from '../public/engine.js';
const doc=text=>({type:'detail',text,readable:true,reviewed:true});
const samples=[['挂号费 10.00','R052'],['特需医事服务费 200.00','R053'],['医疗咨询费 20.00','R053'],['入职体检费 180.00','R054'],['常规体检 120.00','R054'],['美容注射 500.00','R055'],['正畸治疗 600.00','R061'],['配眼镜 200.00','R061'],['中药煎药费 5.00','R052'],['疫苗接种费 80.00','R054'],['磁疗背心 160.00','R057'],['因交通事故造成伤残的治疗费用','R058'],['出国讲学期间发生医药费','R059'],['学术会议期间医药费','R056'],['医保目录外药品 80.00','R060']];
for(const [text,id]of samples)test('费用类别：'+text,()=>assert.ok(scanExpenseItems(doc(text)).some(x=>x.ruleId===id)));
for(const text of ['诊察费 50.00','普通医事服务费 50.00','血常规 20.00','未收挂号费','免收挂号费','挂号费0.00元','报销说明：挂号费不予报销','科室：体检中心','科室：美容科'])test('避免误判：'+text,()=>assert.equal(scanExpenseItems(doc(text)).length,0));
test('诊断中的粉刺等名称不等于实际收费项目',()=>assert.equal(scanExpenseItems({type:'diagnosis',text:'诊断：粉刺'}).length,0));
test('会诊例外保留人工核实，不能据总金额直接扣除',()=>{const r=evaluate({hospital:'',campus:'中关村校区'},[doc('会诊费 80.00\n由医院提出，因病情需要')],[]);const c=r.checks.find(x=>x.id==='R052');assert.equal(c.status,'human');assert.match(c.detail,/例外/);assert.match(c.detail,/不扣减整张票据/);});
test('OCR空格、页码与原文位置',()=>{const rows=scanExpenseItems(doc('【第2页】\n挂 号 费 1 0.00'));assert.equal(rows[0].page,2);assert.equal(rows[0].line,2);assert.match(rows[0].excerpt,/挂号费10\.00/);});
test('对话仅传类别摘要，不传姓名及费用原文',()=>{const d=doc('姓名张某 挂号费 10.00');const signals=expenseSignals(d);assert.deepEqual(signals,[{ruleId:'R052',kind:'listed'}]);assert.ok(!JSON.stringify(signals).includes('张某'));const r=evaluate({campus:'中关村校区',hospital:''},[{type:'detail',reviewed:true,readable:true,expenseSignals:signals}],[]);assert.ok(r.checks.some(x=>x.id==='R052'&&x.status==='human'));});
test('错误类别不会作为费用政策依据',()=>{const r=evaluate({campus:'中关村校区',hospital:''},[{expenseSignals:[{ruleId:'R001',kind:'listed'}]}],[]);assert.ok(!r.checks.some(x=>x.title.includes('费用范围：')));});

for(const text of ['非特需门诊','挂号费免收','挂号费-10.00'])test('否定和冲销：'+text,()=>assert.equal(scanExpenseItems(doc(text)).length,0));
test('真实收费附自费备注仍需提示',()=>assert.ok(scanExpenseItems(doc('挂号费10元 不予报销')).some(x=>x.ruleId==='R052')));

test('手动补充费用名称弥补识别失败',()=>{const rows=scanExpenseItems({...doc('无法识别'),expenseText:'挂号费 10元'});assert.equal(rows[0].ruleId,'R052');assert.equal(rows[0].manual,true);});
test('对照原件改正后不沿用错误费用识别',()=>assert.equal(scanExpenseItems({...doc('体检费100'),expenseText:'血常规20元'}).length,0));
test('手动费用原文不随类别提示发送',()=>assert.ok(!JSON.stringify(expenseSignals({...doc(''),expenseText:'张某 挂号费10元'})).includes('张某')));
