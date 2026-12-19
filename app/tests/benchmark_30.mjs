// Expected answers are specified before running evaluate; do not derive them from predictions.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {evaluate} from '../public/engine.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const out=path.join(root,'evaluation_20261203');await fs.mkdir(out,{recursive:true});
const engine=await fs.readFile(path.join(root,'public/engine.js'));
const db=JSON.parse(await fs.readFile(path.join(root,'public/rules.json'),'utf8'));
const now='2026-12-03T12:00:00+08:00';
const base={campus:'中关村校区',scene:'ordinary',hospital:'海淀医院（医联体）',medicine:'yes',channel:'counter',electronic:'no',fiscal:'yes',visitDate:'2026-11-25',endDate:'2026-11-25',referralUntil:'2026-12-10',checkOver500:'no',specialDrug:'no',expensiveMaterial:'no',isNewStudent:'no'};
const doc=type=>({id:type,name:`模拟_${type}`,type,reviewed:true,readable:true,group:'',amount:'',text:'模拟结构化材料，非OCR识别结果'});
const usual=()=>['receipt','detail','referral','prescription'].map(doc);
const without=t=>usual().filter(d=>d.type!==t);
const signal=(id,status,title='')=>({id,status,titleIncludes:title});
const cases=[];
function add(name,category,description,patch,documents,status,must,forbid=[],extra={}){
 const id=`SIM${String(cases.length+1).padStart(3,'0')}`;
 cases.push({id,name,category,description,synthetic:true,evaluationTime:now,input:{case:{...base,...patch},documents},expected:{status,must,forbid,rationale:description},...extra});
}
add('普通门诊材料齐全且无病历','正常','普通门诊可无病历；原型无法查转诊历史，应保留人工次数核对。',{},usual(),'需人工确认',[signal('R028','ok'),signal('R006','human')],[{status:'missing'}]);
add('缺收费票据','缺件','已提交其他材料，仍应要求补充收费票据。',{},without('receipt'),'待补材料',[signal('R024','missing','收费票据')]);
add('缺费用明细','缺件','主文件要求清单，不因已提交票据而免交。',{},without('detail'),'待补材料',[signal('R025','missing','费用明细')]);
add('普通转诊门诊缺转诊单','缺件','非急诊普通门诊须转诊单。',{},without('referral'),'待补材料',[signal('R003','missing')]);
add('有药无处方','缺件','按用户确认口径，要求补处方。',{},without('prescription'),'待补材料',[signal('R027','missing')]);
add('无药不自动免交','例外','无药应转人工，不能直接判缺处方。',{medicine:'no'},without('prescription'),'需人工确认',[signal('R027','human')],[signal('R027','missing')]);
add('药品情况未知','缺信息','不能将未知当作无药或有药。',{medicine:'unknown'},without('prescription'),'待补充信息',[signal('R027','info')]);
add('门诊投单缺申请表','缺件','投单需门诊投单申请表。',{channel:'drop'},usual(),'待补材料',[signal('R016','missing')]);
add('打印电子票据缺承诺书','缺件','打印电子票据需承诺书。',{electronic:'yes'},usual(),'待补材料',[signal('R017','missing')]);
add('急诊材料齐全无转诊','正常','急诊证据可为诊断证明；不能因无转诊阻断，仍需专项审核。',{scene:'emergency'},['receipt','detail','prescription','diagnosis'].map(doc),'需人工确认',[signal('R029','ok'),signal('R043','human')],[signal('R003','missing')]);
add('急诊证明缺失','缺件','收费材料不能替代急诊病历或诊断证明。',{scene:'emergency'},['receipt','detail','prescription'].map(doc),'待补材料',[signal('R029','missing')]);
add('名单外医院急诊','例外','名单外医保定点等属性仍须人工核实，不自动拒绝。',{scene:'emergency',hospital:'模拟外院（不在名单）'},['receipt','detail','prescription','emergency'].map(doc),'需人工确认',[signal('R041','human'),signal('R043','human')]);
add('转诊住院缺诊断证明','缺件','住院明确需要诊断证明。',{scene:'inpatient'},['receipt','detail','referral'].map(doc),'待补材料',[signal('R033','missing')]);
add('急诊住院缺收住院内容','例外','诊断证明存在，但未确认急诊收住院相关内容。',{scene:'emergency_inpatient',emergencyAdmission:'no'},['receipt','detail','diagnosis'].map(doc),'需人工确认',[signal('R034','human')]);
add('寒暑假返家普通门诊','例外','原则上不报销，保留人工例外确认，不自动拒绝。',{scene:'vacation_regular'},['receipt','detail','prescription'].map(doc),'需人工确认',[signal('R050','human')]);
add('实习就医材料齐全','正常','外地实习含院系证明及诊断证明，未出现其他需人工事项时可完成系统可检查项目。',{scene:'practice'},['receipt','detail','prescription','department','diagnosis'].map(doc),'已完成本系统可检查项目',[signal('R051','ok')],[{status:'missing'},{status:'human'},{status:'info'}]);
add('实习缺院系证明','缺件','不能把普通门诊免交病历扩展为免交院系证明。',{scene:'practice'},['receipt','detail','prescription','diagnosis'].map(doc),'待补材料',[signal('R051','missing','院系证明')]);
add('因病休学缺休学证明','缺件','休学场景须休学证明。',{scene:'suspended'},['receipt','detail','prescription'].map(doc),'待补材料',[signal('R023','missing')]);
add('专科病种未匹配','例外','医院在名单内仍应核对限定病种。',{hospital:'北京地坛医院',diseaseMatch:'unknown'},usual(),'需人工确认',[signal('R039','human')]);
add('其他校区申请','范围','本项目只覆盖中关村，不能以范围外宣告学校拒报。',{campus:'其他校区'},usual(),'需人工确认',[signal('R001','human')]);
add('就诊晚于转诊截止日','期限','超出转诊单载明日期，应人工核实。',{referralUntil:'2026-11-20'},usual(),'需人工确认',[signal('R005','human')]);
add('超三个月报销期限','期限','过期应提示人工，不直接作批准或拒绝结论。',{visitDate:'2026-07-01',endDate:'2026-07-01'},usual(),'需人工确认',[signal('R007','human')]);
add('单项检查超过500元','费用','超过500元需专项审核；本例费用为已人工确认的超过阈值事实。',{checkOver500:'yes'},usual(),'需人工确认',[signal('R043','human','超过500')]);
const unequal=usual();Object.assign(unequal[0],{group:'A01',amount:'180.00'});Object.assign(unequal[1],{group:'A01',amount:'150.00'});
add('同笔费用票据明细不符','金额','相同费用组金额不一致，应人工核对。',{},unequal,'需人工确认',[signal('R025','human','费用组 A01')]);
const duplicate=usual();duplicate[0].fingerprint='synthetic_same_content';duplicate.push({...duplicate[0],id:'duplicate_receipt'});
add('重复上传相同附件','重复','本次申请相同文件应提示，不能声称全校查重。',{},duplicate,'需人工确认',[signal('R018','human','重复附件')]);
const failed=usual();Object.assign(failed[0],{reviewed:false,readable:false,text:'',extraction:{success:false,error:'OCR_TIMEOUT'}});
add('OCR超时且未经人工确认','工具失败','未取得可读且经确认材料，不能视为票据核验通过。',{},failed,'待补材料',[signal('R024','missing','收费票据')]);
add('非法结束日期','数据边界','日期不是有效日历日期，应要求更正，不能标为期限检查通过。',{endDate:'不是日期'},usual(),'待补充信息',[signal('R007','info')],[signal('R007','ok')]);
add('结束日期早于就诊日期','数据边界','结束时间不能早于就诊日期，应要求更正。',{visitDate:'2026-11-28',endDate:'2026-11-25'},usual(),'待补充信息',[signal('R007','info')]);
add('特殊药品与贵重材料同时出现','组合条件','5%及20%两个适用条件均需单独保留，不能只报告其中一项。',{specialDrug:'yes',expensiveMaterial:'yes'},usual(),'需人工确认',[signal('R044','human'),signal('R047','human')]);
add('补处方后再次预检','补件闭环','同一申请首次缺处方，补充后该缺件应消失，转诊历史人工核对仍保留。',{},usual(),'需人工确认',[signal('R027','ok'),signal('R006','human')],[signal('R027','missing')],{before:{documents:without('prescription'),expected:{status:'待补材料',must:[signal('R027','missing')]}}});

// Freeze reusable data before executing any prediction. No changes to engine in this benchmark.
await fs.writeFile(path.join(out,'模拟测试集_30份.json'),JSON.stringify({metadata:{synthetic:true,scope:'结构化规则预检，不评估OCR或大模型',standard:'v1.1规则＋用户已确认口径＋数据一致性要求',groundTruth:'AI编写的预期答案，尚未经校医院人工标注；不据本结果宣称真实业务准确率',evaluationTime:now,total:30,engineSha256:crypto.createHash('sha256').update(engine).digest('hex')},cases},null,2));
await fs.mkdir(path.join(out,'cases'),{recursive:true});
for(const c of cases)await fs.writeFile(path.join(out,'cases',c.id+'.json'),JSON.stringify(c,null,2));
const matches=(x,s)=>(!s.id||x.id===s.id)&&(!s.status||x.status===s.status)&&(!s.titleIncludes||x.title.includes(s.titleIncludes));
function compare(actual,expected){const failures=[];if(actual.status!==expected.status)failures.push(`总状态：预期${expected.status}，实际${actual.status}`);for(const s of expected.must||[])if(!actual.checks.some(x=>matches(x,s)))failures.push(`漏检或状态错误：${s.id} ${s.titleIncludes} ${s.status}`);for(const s of expected.forbid||[])if(actual.checks.some(x=>matches(x,s)))failures.push(`出现禁止结果：${s.id||'任意规则'} ${s.status}`);return failures;}
const results=[];
for(const c of cases){
 let actual,errors=[],exception=null,beforeActual=null;
 try{actual=evaluate(c.input.case,c.input.documents,db.hospitals,new Date(now));errors=compare(actual,c.expected);if(c.before){beforeActual=evaluate(c.input.case,c.before.documents,db.hospitals,new Date(now));errors.push(...compare(beforeActual,c.before.expected).map(x=>'补件前：'+x));}}catch(e){exception=String(e);errors.push('程序异常：'+exception);}
 results.push({id:c.id,name:c.name,category:c.category,passed:errors.length===0,statusCorrect:actual?.status===c.expected.status,expected:c.expected,actual,beforeActual,errors,exception});
}
const passed=results.filter(x=>x.passed).length,statusCorrect=results.filter(x=>x.statusCorrect).length;
let mustCount=0,mustHit=0,forbidCount=0,forbidHit=0;
for(const r of results){for(const s of r.expected.must){mustCount++;if(r.actual?.checks.some(x=>matches(x,s)))mustHit++;}for(const s of r.expected.forbid){forbidCount++;if(r.actual?.checks.some(x=>matches(x,s)))forbidHit++;}}
const report={scope:'现有规则引擎离线测试；未修改引擎以适配测试',sampleSize:30,passed,statusCorrect,casePassRate:passed/30,statusAccuracy:statusCorrect/30,requiredCheckRecall:mustHit/mustCount,requiredCheckHits:mustHit,requiredCheckCount:mustCount,forbiddenCheckViolations:forbidHit,forbiddenCheckCount:forbidCount,results};
await fs.writeFile(path.join(out,'测试结果.json'),JSON.stringify(report,null,2));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=x=>(x*100).toFixed(1)+'%';
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>报销原型30例测试报告</title><style>body{font:16px/1.7 'Microsoft YaHei',sans-serif;background:#f5f7f8;color:#193b3a;margin:32px auto;padding:0 24px;max-width:1300px}h1{font-size:29px}section,details{background:white;border:1px solid #dce7e2;border-radius:10px;padding:20px;margin:18px 0}.metrics{display:flex;gap:20px;flex-wrap:wrap}.metric{padding:15px 22px;background:#edf5f1;border-radius:8px}b{font-size:24px}table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:12px;border-bottom:1px solid #e1e7e5;vertical-align:top}th{background:#eaf1ee}.fail{color:#ad4339}.ok{color:#176956}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f4f6f6;padding:14px;font-size:13px}.note{color:#617573}summary{cursor:pointer;font-weight:600}code{font-size:14px}</style><h1>报销原型：30份模拟数据测试报告</h1><p>评估时间固定：2026-12-03 12:00（北京时间）｜规则 v1.1｜范围：中关村校区</p><section><strong>本次测的是结构化规则检查，不是大模型或OCR准确率。</strong><p>30份完全虚构案例含明确输入和预期答案，预期答案在调用程序前写入。程序运行后未为提高成绩修改引擎。标准答案由AI依据规则和项目口径编写，仍需业务人员复核。SIM026模拟OCR失败后的下游状态，不实际调用OCR；SIM027、SIM028为数据防御测试，可能超出原生日期控件的正常输入。</p></section><div class="metrics"><div class="metric">整例严格通过<br><b>${passed}/30</b>（${pct(passed/30)}）</div><div class="metric">总体状态一致<br><b>${statusCorrect}/30</b>（${pct(statusCorrect/30)}）</div><div class="metric">指定必检项命中<br><b>${mustHit}/${mustCount}</b>（${pct(mustHit/mustCount)}）</div><div class="metric">禁止结果出现<br><b>${forbidHit}/${forbidCount}</b></div></div><p class="note">严格通过要求：总体状态正确、所有指定必检项出现、禁止项未出现、补件前后均符合预期。未穷举全部检查项，必检项命中率不等于完整精准率。模拟样本不用于推断真实业务收益。</p><section><h2>逐例结果</h2><table><thead><tr><th>编号</th><th>案例</th><th>类别</th><th>预期状态</th><th>实际状态</th><th>严格结果</th></tr></thead><tbody>${results.map(r=>`<tr><td>${r.id}</td><td>${esc(r.name)}</td><td>${esc(r.category)}</td><td>${esc(r.expected.status)}</td><td>${esc(r.actual?.status||r.exception)}</td><td class="${r.passed?'ok':'fail'}">${r.passed?'通过':'未通过'}</td></tr>`).join('')}</tbody></table></section><section><h2>发现的问题</h2>${results.filter(r=>!r.passed).map(r=>`<h3 class="fail">${r.id} ${esc(r.name)}</h3><ul>${r.errors.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`).join('')||'<p>本次未发现违反所写预期的案例。</p>'}<p>优先处理非法／矛盾日期检查，以及并存费用条件的独立报告。修复后应保留本次基线，再用新增独立案例复测。</p></section><h2>全部输入、标准答案与实际输出</h2>${cases.map((c,i)=>`<details><summary>${c.id} ${esc(c.name)} · ${results[i].passed?'通过':'未通过'}</summary><p>${esc(c.description)}</p><h3>模拟输入及预期</h3><pre>${esc(JSON.stringify(c,null,2))}</pre><h3>实际输出</h3><pre>${esc(JSON.stringify(results[i],null,2))}</pre></details>`).join('')}<p class="note">引擎SHA-256：${crypto.createHash('sha256').update(engine).digest('hex')}。原始数据：模拟测试集_30份.json；机器可读结果：测试结果.json；各案例位于cases目录。</p></html>`;
await fs.writeFile(path.join(out,'30例测试报告.html'),html);
console.log(JSON.stringify({passed,total:30,statusCorrect,mustHit,mustCount,forbidHit,failed:results.filter(r=>!r.passed).map(r=>({id:r.id,errors:r.errors})),output:out},null,2));
