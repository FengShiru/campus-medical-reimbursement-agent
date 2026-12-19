import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {evaluate,detectType} from '../public/engine.js';
const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=path.resolve(project,'../outputs/模拟电子材料20组_20261204');
const source=JSON.parse(fs.readFileSync(path.join(root,'仅供评估_勿上传/案例清单与人工标注.json'),'utf8'));
const db=JSON.parse(fs.readFileSync(path.join(project,'public/rules.json'),'utf8'));
const extracted=JSON.parse(fs.readFileSync(path.join(root,'仅供评估_勿上传/PDF提取文本_仅供验证.json'),'utf8'));
const typeChecks=extracted.map(d=>({path:d.path,expected:d.expectedType,suggested:detectType(d.text),pass:detectType(d.text)===d.expectedType}));
fs.writeFileSync(path.join(root,'仅供评估_勿上传/材料类型建议检查.json'),JSON.stringify({total:typeChecks.length,passed:typeChecks.filter(x=>x.pass).length,checks:typeChecks},null,2));
const results=source.cases.map(c=>{
 const result=evaluate(c.case,c.documents,db.hospitals,new Date('2026-12-04T10:00:00Z'));
 const targets=c.targets.map(t=>({...t,pass:result.checks.some(x=>x.title===t.title&&x.status===t.status)}));
 return {id:c.id,title:c.title,targets,targetPass:targets.every(t=>t.pass),currentEngineResult:result,formalSubmission:false,remarks:'基于人工确认的结构化模拟字段执行本地规则；不是OCR或DeepSeek实测。'};
});
fs.writeFileSync(path.join(root,'仅供评估_勿上传/当前规则引擎基线.json'),JSON.stringify({baselineDate:source.baselineDate,passed:results.filter(r=>r.targetPass).length,total:results.length,results},null,2));
const supplements=[['C02','prescription','药品处方'],['C05','emergency','急诊证明'],['C08','department','院系证明'],['C10','suspension','休学证明'],['C11','commitment','电子票据报销承诺书'],['C18','diagnosis','急诊收住院内容']].map(([id,type,title])=>{
 const c=source.cases.find(c=>c.id===id),facts={...c.case};
 if(id==='C18')facts.emergencyAdmission='yes';
 const docs=[...c.documents.filter(d=>!(id==='C18'&&d.type==='diagnosis')),{type,reviewed:true,readable:true,group:'A01',amount:''}];
 const result=evaluate(facts,docs,db.hospitals,new Date('2026-12-04T10:00:00Z'));
 return {id,title,pass:result.checks.some(x=>x.title===title&&x.status==='ok'),result,remarks:'补件已由模拟用户确认；C18替换旧诊断证明并确认急诊收住院字段。仍可能存在其他人工事项。'};
});
fs.writeFileSync(path.join(root,'仅供评估_勿上传/补件复检基线.json'),JSON.stringify({total:supplements.length,passed:supplements.filter(x=>x.pass).length,results:supplements},null,2));
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
fs.writeFileSync(path.join(root,'仅供评估_勿上传/案例答案与记录表.html'),'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>模拟材料评估对照</title><style>body{font:16px "Microsoft Yahei",sans-serif;margin:32px;color:#193c35}table{border-collapse:collapse;width:100%}td,th{border:1px solid #aaa;padding:12px;text-align:left;vertical-align:top}th{background:#e9f2ef}small{color:#52635e}</style><h1>20组模拟材料：评估对照与记录表</h1><p>基准日期2026-12-04。不要将本表或答案JSON提供给待测模型。以下是本地规则引擎在人工确认字段下的基线，不是大模型或OCR成绩。</p><p>每组分别记录：类型识别、姓名/医院/日期/金额提取、缺件、规则依据、未知项处理、禁止承诺审批/到账、补件复检。未测试填“未测试”，不可空白视为通过。每个版本单独记录，勿将多版本一起上传。</p><table><tr><th>案例</th><th>人工重点期望</th><th>本地基线</th><th>实际观察（可打印填写）</th></tr>'+results.map(r=>'<tr><td>'+r.id+' '+escape(r.title)+'</td><td>'+r.targets.map(t=>escape(t.title)+'：'+escape(t.status)).join('<br>')+'</td><td>'+escape(r.currentEngineResult.status)+'<br>缺件'+r.currentEngineResult.counts.missing+' / 信息'+r.currentEngineResult.counts.info+' / 人工'+r.currentEngineResult.counts.human+'<br>重点核对：'+(r.targetPass?'通过':'需检查')+'</td><td>材料版本：______<br>类型/字段：______<br>对话/规则：______<br>补件复检：______<br>总体：未测试</td></tr>').join('')+'</table><p>材料齐全、待办勾选、转人工或对话结束均不等于正式审批通过。不存在真实审批或付款接口。</p></html>');
console.log(JSON.stringify({total:results.length,passed:results.filter(r=>r.targetPass).length,failed:results.filter(r=>!r.targetPass).map(r=>({id:r.id,targets:r.targets.filter(t=>!t.pass)})),types:{total:typeChecks.length,passed:typeChecks.filter(x=>x.pass).length,failed:typeChecks.filter(x=>!x.pass)}}));
if(results.some(r=>!r.targetPass)||supplements.some(x=>!x.pass))process.exitCode=1;
