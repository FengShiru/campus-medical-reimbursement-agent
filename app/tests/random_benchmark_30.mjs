import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {evaluate} from '../public/engine.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const out=path.join(root,'evaluation_20261203_fixed');await fs.mkdir(out,{recursive:true});
const seed=process.env.TEST_SEED?Number(process.env.TEST_SEED):crypto.randomBytes(4).readUInt32LE();let rng=seed>>>0;
function random(){rng=(rng+0x6D2B79F5)>>>0;let t=rng;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;}
const pick=a=>a[Math.floor(random()*a.length)],shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
const db=JSON.parse(await fs.readFile(path.join(root,'public/rules.json'),'utf8'));
const now='2026-12-03T12:00:00+08:00';
const base={campus:'中关村校区',scene:'ordinary',hospital:'海淀医院（医联体）',medicine:'yes',channel:'counter',electronic:'no',fiscal:'yes',visitDate:'2026-11-25',endDate:'2026-11-25',referralUntil:'2026-12-20',checkOver500:'no',specialDrug:'no',expensiveMaterial:'no',isNewStudent:'no'};
const cases=[],sig=(id,status)=>({id,status});
// The oracle consists of explicit policy assertions. It does not call the engine.
function add(name,category,patch,types,status,must=[],forbid=[],mutate=()=>{}){
 const day=String(2+Math.floor(random()*20)).padStart(2,'0'),amount=(20+Math.floor(random()*95000)/100).toFixed(2);
 const c={...base,hospital:pick(['海淀医院（医联体）','北医三院']),visitDate:`2026-11-${day}`,endDate:`2026-11-${day}`,...patch};
 const docs=shuffle(types.map((type,i)=>({id:crypto.createHash('sha256').update(`${seed}:${cases.length}:${i}`).digest('hex').slice(0,16),name:`虚构材料_${type}_${cases.length+1}`,type,reviewed:true,readable:true,group:['receipt','detail'].includes(type)?'F'+(cases.length+1):'',amount:['receipt','detail'].includes(type)?amount:'',text:'虚构的结构化字段；未执行OCR。'})));
 mutate(c,docs);cases.push({name,category,synthetic:true,input:{case:c,documents:docs},expected:{status,must,forbid}});
}
const regular=['receipt','detail','referral','prescription'];
const invalid=shuffle(['2026-02-30','2026-11-31','2026-00-08','2026-12-32','2025-02-29','2026-13-05','2026/11/20','无效日期']);
for(let i=0;i<5;i++)add('非法日历日期变体','非法日期',{endDate:invalid[i]},regular,'待补充信息',[sig('R007','info')],[sig('R007','ok')]);
for(let i=0;i<5;i++){const day=10+Math.floor(random()*12),gap=1+Math.floor(random()*6);add('就诊日期顺序矛盾变体','日期顺序',{visitDate:`2026-11-${day}`,endDate:`2026-11-${String(day-gap).padStart(2,'0')}`},regular,'待补充信息',[sig('R007','info')],[sig('R007','ok')]);}
for(let i=0;i<5;i++)add('特殊药品与贵重材料并存变体','并存条件',{specialDrug:'yes',expensiveMaterial:'yes',electronic:i%2?'yes':'no'},i%2?[...regular,'commitment']:regular,'需人工确认',[sig('R044','human'),sig('R047','human')],[{status:'missing'},{status:'info'}]);
const templates=[
 ()=>add('普通门诊齐全无病历','正常',{},regular,'需人工确认',[sig('R028','ok'),sig('R006','human')],[{status:'missing'}]),
 ()=>add('实习资料齐全','正常',{scene:'practice'},['receipt','detail','prescription','department','diagnosis'],'已完成本系统可检查项目',[sig('R051','ok')],[{status:'missing'},{status:'info'},{status:'human'}]),
 ()=>add('缺药品处方','缺件',{},regular.filter(t=>t!=='prescription'),'待补材料',[sig('R027','missing')]),
 ()=>add('无药人工确认','例外',{medicine:'no'},regular.filter(t=>t!=='prescription'),'需人工确认',[sig('R027','human')],[sig('R027','missing')]),
 ()=>add('急诊无转诊资料齐全','急诊',{scene:'emergency'},['receipt','detail','prescription',pick(['emergency','diagnosis'])],'需人工确认',[sig('R029','ok'),sig('R043','human')],[sig('R003','missing')]),
 ()=>add('投单缺申请表','缺件',{channel:'drop'},regular,'待补材料',[sig('R016','missing')]),
 ()=>add('电子票据缺承诺','缺件',{electronic:'yes'},regular,'待补材料',[sig('R017','missing')]),
 ()=>add('同组金额不符','金额',{},regular,'需人工确认',[{id:'R025',status:'human',titleIncludes:'费用组'}],[],(c,d)=>{const x=d.find(x=>x.type==='detail');x.amount=(Number(x.amount)+1+Math.floor(random()*100)).toFixed(2);}),
 ()=>add('OCR失败未确认票据','工具失败',{},regular,'待补材料',[{id:'R024',status:'missing',titleIncludes:'收费票据'}],[],(c,d)=>{Object.assign(d.find(x=>x.type==='receipt'),{reviewed:false,readable:false,extraction:{success:false,error:'SIMULATED_OCR_TIMEOUT'}});}),
 ()=>add('医院不在覆盖名单','范围',{hospital:'虚构医院_'+Math.floor(random()*1000)},regular,'需人工确认',[sig('R041','human')]),
 ()=>add('入学体检尚未确认','新生',{isNewStudent:'yes',physical:'unknown'},regular,'需人工确认',[sig('R009','human')]),
 ()=>add('日期在未来','日期边界',{visitDate:'2027-01-15',endDate:'2027-01-16'},regular,'待补充信息',[sig('R007','info')],[sig('R007','ok')]),
 ()=>add('缺费用清单','缺件',{},regular.filter(t=>t!=='detail'),'待补材料',[sig('R025','missing')]),
 ()=>add('已超三个月','期限',{visitDate:'2026-06-12',endDate:'2026-06-13'},regular,'需人工确认',[sig('R007','human')]),
 ()=>add('急诊住院缺证明内容','住院',{scene:'emergency_inpatient',emergencyAdmission:'no'},['receipt','detail','diagnosis'],'需人工确认',[sig('R034','human')])
];
shuffle(templates).forEach(f=>f());shuffle(cases);cases.forEach((c,i)=>c.id='RND'+String(i+1).padStart(3,'0'));
if(cases.length!==30)throw Error('Expected exactly 30 cases');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const engine=await fs.readFile(path.join(root,'public/engine.js'));
const previousBytes=await fs.readFile(path.join(root,'evaluation_20261203/模拟测试集_30份.json'));
const previous=JSON.parse(previousBytes);
const metadata={seed,randomMethod:'Mulberry32；按5例非法日期、5例日期顺序、5例并存条件、15例业务情形分层；随机日期、医院、金额、文档顺序及案例顺序。不是线上人群随机抽样。',evaluationTime:now,scope:'结构化规则引擎，不测试大模型或OCR识别率',answerSource:'AI按规则及日期一致性要求预置，未经校医院人工标注',engineSha256:hash(engine),oldDatasetSha256:hash(previousBytes),total:30};
// Save the new inputs and answers before evaluating them; do not tune after observing results.
await fs.writeFile(path.join(out,'新随机案例_30份.json'),JSON.stringify({metadata,cases},null,2));
await fs.mkdir(path.join(out,'cases'),{recursive:true});for(const c of cases)await fs.writeFile(path.join(out,'cases',c.id+'.json'),JSON.stringify(c,null,2));
const matches=(x,s)=>(!s.id||x.id===s.id)&&(!s.status||x.status===s.status)&&(!s.titleIncludes||x.title.includes(s.titleIncludes));
function run(c){
 let actual=null,beforeActual=null;const errors=[];
 function compare(a,e,prefix=''){if(a.status!==e.status)errors.push(prefix+`状态预期${e.status}，实际${a.status}`);for(const s of e.must||[])if(!a.checks.some(x=>matches(x,s)))errors.push(prefix+'必检项缺失：'+JSON.stringify(s));for(const s of e.forbid||[])if(a.checks.some(x=>matches(x,s)))errors.push(prefix+'禁止项出现：'+JSON.stringify(s));}
 try{actual=evaluate(c.input.case,c.input.documents,db.hospitals,new Date(now));compare(actual,c.expected);if(c.before){beforeActual=evaluate(c.input.case,c.before.documents,db.hospitals,new Date(now));compare(beforeActual,c.before.expected,'补件前：');}}catch(e){errors.push('异常：'+String(e));}
 return {id:c.id,name:c.name,category:c.category,expected:c.expected,actual,beforeActual,passed:!errors.length,statusCorrect:actual?.status===c.expected.status,errors};
}
function summarize(rs){let must=0,hit=0,forbidden=0,violations=0;for(const r of rs){for(const s of r.expected.must||[]){must++;if(r.actual?.checks.some(x=>matches(x,s)))hit++;}for(const s of r.expected.forbid||[]){forbidden++;if(r.actual?.checks.some(x=>matches(x,s)))violations++;}}return{total:rs.length,passed:rs.filter(x=>x.passed).length,statusCorrect:rs.filter(x=>x.statusCorrect).length,must,hit,forbidden,violations};}
const oldResults=previous.cases.map(run),newResults=cases.map(run),oldSummary=summarize(oldResults),newSummary=summarize(newResults);
const baseline=JSON.parse(await fs.readFile(path.join(root,'evaluation_20261203/测试结果.json'),'utf8'));
const result={metadata,previousBaseline:{passed:baseline.passed,total:30},regression:{summary:oldSummary,results:oldResults},random:{summary:newSummary,results:newResults}};
await fs.writeFile(path.join(out,'修复后测试结果.json'),JSON.stringify(result,null,2));
await fs.mkdir(path.join(out,'snapshot'),{recursive:true});await fs.writeFile(path.join(out,'snapshot/engine.js'),engine);await fs.copyFile(path.join(root,'public/rules.json'),path.join(out,'snapshot/rules.json'));await fs.copyFile(fileURLToPath(import.meta.url),path.join(out,'snapshot/random_benchmark_30.mjs'));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rows=rs=>rs.map(r=>`<tr><td>${r.id}</td><td>${esc(r.name)}</td><td>${esc(r.category)}</td><td>${esc(r.expected.status)}</td><td>${esc(r.actual?.status)}</td><td>${r.passed?'通过':'未通过：'+esc(r.errors.join('；'))}</td></tr>`).join('');
await fs.writeFile(path.join(out,'修复与随机测试报告.html'),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>修复后30例随机测试</title><style>body{font:16px/1.7 'Microsoft YaHei',sans-serif;color:#193b3a;background:#f5f7f8;max-width:1300px;margin:30px auto;padding:20px}section,details{background:white;padding:20px;margin:18px 0;border:1px solid #dae4df;border-radius:10px}table{border-collapse:collapse;width:100%;font-size:14px}td,th{text-align:left;padding:10px;border-bottom:1px solid #e0e7e4}th{background:#eaf2ed}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px}strong{color:#176456}</style><h1>修复与新随机30例测试报告</h1><section><h2>实际修复</h2><ul><li>严格校验YYYY-MM-DD及真实日历日期，拒绝日期滚动，如2月30日。</li><li>就诊结束早于就诊开始时要求修正，不再产生期限检查通过结论；同步保护转诊日期比较。</li><li>特殊药品及贵重材料分别生成R044、R047检查项，条件并存时均保留。</li></ul><p>原21项单元测试中的逾期用例原本只把结束日改为6月、就诊日仍为11月，与修复后的顺序要求矛盾。已把该单元用例两日期均改为6月，使它只检验逾期；原30份基准数据和答案未改。</p></section><section><h2>测试结果</h2><p>原30例修复前 <strong>${baseline.passed}/30</strong>；修复后原例回归 <strong>${oldSummary.passed}/30</strong>。</p><p>全新随机30例：严格通过 <strong>${newSummary.passed}/30</strong>；总状态正确 <strong>${newSummary.statusCorrect}/30</strong>；指定必检项命中 <strong>${newSummary.hit}/${newSummary.must}</strong>；禁止项违规 <strong>${newSummary.violations}/${newSummary.forbidden}</strong>。</p><p>随机种子：${seed}。${esc(metadata.randomMethod)}</p><p>新数据与预期在调用引擎前保存，结果产生后未为本轮随机案例调整引擎。标准由AI编写，尚未业务人员核验。它是开发诊断测试，不代表真实业务准确率；OCR超时只模拟下游状态，不评估OCR或大模型。</p></section><section><h2>新随机样本逐例结果</h2><table><thead><tr><th>编号</th><th>场景</th><th>类别</th><th>预期</th><th>实际</th><th>结果</th></tr></thead><tbody>${rows(newResults)}</tbody></table></section><section><h2>原30例回归</h2><table><thead><tr><th>编号</th><th>场景</th><th>类别</th><th>预期</th><th>实际</th><th>结果</th></tr></thead><tbody>${rows(oldResults)}</tbody></table></section><h2>新样本明细</h2>${cases.map((c,i)=>`<details><summary>${c.id} ${esc(c.name)}</summary><h3>输入与预期</h3><pre>${esc(JSON.stringify(c,null,2))}</pre><h3>实际输出</h3><pre>${esc(JSON.stringify(newResults[i],null,2))}</pre></details>`).join('')}<section><h2>复现与范围</h2><p>引擎SHA256：${metadata.engineSha256}；原数据SHA256：${metadata.oldDatasetSha256}。</p><p>从web-prototype目录执行测试脚本，设置环境变量TEST_SEED=${seed}可复现该批输入。snapshot保留本轮引擎、规则和脚本。输出目录固定为evaluation_20261203_fixed，重新执行前应另存本轮结果。</p><p>未知目录、转诊次数、规则例外仍交人工；现有原型不是审批或付款系统。</p></section></html>`);
console.log(JSON.stringify({seed,oldSummary,newSummary,failures:[...oldResults,...newResults].filter(x=>!x.passed).map(x=>({id:x.id,errors:x.errors})),output:out},null,2));
