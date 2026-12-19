import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {extractMaterialFields,validateMaterialField,makeApplicationRecord,detectType} from '../public/engine.js';
const db=JSON.parse(fs.readFileSync(new URL('../public/rules.json',import.meta.url)));
test('F01 fields retain original evidence and page, never auto-confirm',()=>{const f=extractMaterialFields('【第2页】\n患者姓名：张测试 性别：女\n就诊日期：2026年11月2日\n金额合计：￥1,203.50\n发票号码：AB-123','receipt');assert.equal(f.patientName.value,'张测试');assert.equal(f.amount.value,'1203.50');assert.equal(f.visitDate.value,'2026-11-02');assert.equal(f.invoiceNumber.value,'AB-123');assert.equal(f.amount.page,2);assert.equal(f.amount.confirmed,false);assert.match(f.amount.evidence,/1,203/);});
test('F02 conflicting totals stay blank and expose both sources',()=>{const f=extractMaterialFields('合计金额：120.00\n合计金额：140.00','receipt');assert.equal(f.amount.value,'');assert.equal(f.amount.ambiguous,true);assert.equal(f.amount.options.length,2);});
test('F03 item prices, personal payments and dates of issue do not become total or visit date',()=>{const f=extractMaterialFields('单价：12.00\n个人支付：120.00\n开票日期：2026-11-20\n材料编号：TEST123','receipt');for(const x of Object.values(f))assert.equal(x.value,'');});
test('F04 blank extraction remains blank',()=>{assert.ok(Object.values(extractMaterialFields('')).every(x=>!x.value&&!x.confirmed));});
test('F05 edited dates and amounts must be valid',()=>{for(const [k,v]of [['amount','-1'],['amount','1.234'],['visitDate','2026-02-30'],['hospital','']])assert.ok(validateMaterialField(k,v));assert.equal(validateMaterialField('amount','0.00'),'');});
test('F06 document identity and evidence are not persisted into history',()=>{const fields=extractMaterialFields('患者姓名：PRIVATE_NAME\n票据号码：PRIVATE123','receipt');const r=makeApplicationRecord({case:{},documents:[{type:'receipt',fields}]},{id:'test'});assert.ok(!JSON.stringify(r).includes('PRIVATE'));});
test('F07 unreadable / unknown type text does not silently supply amount',()=>assert.equal(extractMaterialFields('合计金额：120.00','unknown').amount.value,''));
test('F08 institution names map to exact school-list display names',()=>assert.equal(extractMaterialFields('医疗机构（测试字段）：'+db.hospitals[1][1],'receipt',db.hospitals).hospital.value,db.hospitals[1][1]));
test('F09 institution certificate classification covers previous known gap',()=>assert.equal(detectType('院 系 证 明（实习／社会实践·模拟）'),'department'));
test('F10 no hospital inferred from treatment recommendation or referral destination',()=>assert.equal(extractMaterialFields('建议到北京医院就诊\n拟转入：北京医院','referral',db.hospitals).hospital.value,''));
test('F11 repeated identical evidence is not a false conflict',()=>assert.equal(extractMaterialFields('合计金额：120\n合计金额：120.00','receipt').amount.ambiguous,false));
test('F12 adjacent payee and cashier columns cannot contaminate hospital',()=>assert.equal(extractMaterialFields('收款单位（章）：海淀医院(医联体) 复核人：演示复核 收款人：演示收费','receipt',db.hospitals).hospital.value,db.hospitals[1][1]));
test('F13 uppercase and lowercase totals on one line prefer explicit numeric total',()=>assert.equal(extractMaterialFields('金额合计（大写）：壹佰捌拾陆元伍角整 金额合计（小写）：￥186.50','receipt').amount.value,'186.50'));
const root=new URL('../../outputs/模拟电子材料20组_20261204/仅供评估_勿上传/',import.meta.url);
const source=JSON.parse(fs.readFileSync(new URL('PDF提取文本_仅供验证.json',root)));
const cases=JSON.parse(fs.readFileSync(new URL('案例清单与人工标注.json',root))).cases;
const outcomes=[];
for(const doc of source){
 const id=doc.path.match(/C\d{2}/)[0],c=cases.find(x=>x.id===id),f=extractMaterialFields(doc.text,doc.expectedType,db.hospitals);
 const targets={hospital:c.case.hospital,patientName:`测试学生${id.slice(1)}号`,visitDate:c.case.visitDate};
 if(['receipt','detail'].includes(doc.expectedType)){
  const d=c.documents.find(d=>d.path===doc.path);targets.amount=d.amount;
  if(doc.expectedType==='receipt')targets.invoiceNumber=`TEST-${id}-${d.group}`;
 }
 const same=(k,v)=>k==='hospital'?f[k].value.normalize('NFKC')===v.normalize('NFKC'):f[k].value===v;
 test('fixture '+doc.path,()=>{for(const[k,v]of Object.entries(targets))assert.ok(same(k,v),`${k}: ${f[k].value} != ${v}`);assert.ok(Object.values(f).every(x=>!x.confirmed));});
 outcomes.push({path:doc.path,fields:Object.entries(targets).map(([key,expected])=>({key,expected,actual:f[key].value,pass:same(key,expected)}))});
}
fs.mkdirSync(new URL('../evaluation_fields_20261205/',import.meta.url),{recursive:true});
fs.writeFileSync(new URL('../evaluation_fields_20261205/文字PDF字段提取结果.json',import.meta.url),JSON.stringify({source:'85份模拟文字PDF提取文本；不是OCR或大模型通过率',documents:outcomes.length,totalFields:outcomes.flatMap(x=>x.fields).length,passedFields:outcomes.flatMap(x=>x.fields).filter(x=>x.pass).length,outcomes},null,2));
