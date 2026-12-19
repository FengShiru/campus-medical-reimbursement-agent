export const TYPES={receipt:'收费票据',detail:'费用明细',referral:'转诊单',prescription:'药品处方',diagnosis:'诊断证明',emergency:'急诊病历',department:'院系证明',suspension:'休学证明',application:'门诊投单申请表',commitment:'电子票据报销承诺书',unknown:'待确认类型'};
export const SCENES={ordinary:'普通转诊门诊',emergency:'急诊门诊',vacation:'寒暑假返家急诊',vacation_regular:'寒暑假返家普通门诊',practice:'外地实习／社会实践',suspended:'因病休学',inpatient:'转诊住院',emergency_inpatient:'急诊住院'};
export const RECORDS_KEY='campus-reimbursement.records.v1';
export const DRAFT_KEY='campus-reimbursement.draft.v1';
export function makeApplicationDraft(snapshot,{title='',linkedRecordId=null,step=0,guideDraft={},now=new Date().toISOString()}={}){
 const record=makeApplicationRecord({...snapshot,result:null,dirty:true},{id:'autosaved-draft',title,now});
 return {version:1,updatedAt:now,record,linkedRecordId:typeof linkedRecordId==='string'?linkedRecordId.slice(0,80):null,step:Number.isInteger(step)?Math.max(0,Math.min(2,step)):0,guideDraft:Object.fromEntries(Object.entries(guideDraft).filter(([k,v])=>Object.hasOwn(GUIDE_FIELDS,k)&&typeof v==='string').map(([k,v])=>[k,v.slice(0,150)]))};
}
export function loadApplicationDraft(storage){
 const raw=storage.getItem(DRAFT_KEY);if(!raw)return null;
 let d;try{d=JSON.parse(raw);}catch{throw Error('上次草稿无法解析，未覆盖原数据。可选择放弃旧草稿后重新开始。');}
 if(!d||d.version!==1||!d.record||typeof d.record.case!=='object'||!d.record.case||!Array.isArray(d.record.materials))throw Error('上次草稿格式异常，未覆盖原数据。');
 return makeApplicationDraft({case:d.record.case,documents:d.record.materials,demo:d.record.demo},{title:d.record.title,linkedRecordId:d.linkedRecordId,step:d.step,guideDraft:d.guideDraft||{},now:d.updatedAt});
}
export function saveApplicationDraft(storage,draft){
 loadApplicationDraft(storage);
 const raw=JSON.stringify(draft);if(raw.length>60000)throw Error('草稿过大，请手动保存申请摘要。');
 try{storage.setItem(DRAFT_KEY,raw);}catch{throw Error('自动保存失败：浏览器存储不可用或已满，请手动导出。');}
}
export const PROGRESS_STATES={preparing:'准备中',supplement:'待补件',delivered:'已自行投递',returned:'已收到退回通知',paid:'已到账'};
const taskKey=x=>x.id+'|'+x.title;
export function cleanWorkflow(value={}){
 if(!value||typeof value!=='object'||Array.isArray(value))value={};
 const text=(v,n)=>typeof v==='string'?v.slice(0,n):'';
 return {status:Object.hasOwn(PROGRESS_STATES,value.status)?value.status:'preparing',
  timeline:(Array.isArray(value.timeline)?value.timeline:[]).slice(-50).filter(x=>x&&Object.hasOwn(PROGRESS_STATES,x.status)).map(x=>({status:x.status,at:text(x.at,40),date:text(x.date,10),note:text(x.note,200),source:'user'})),
  tasks:(Array.isArray(value.tasks)?value.tasks:[]).slice(0,150).filter(x=>x&&typeof x.id==='string'&&typeof x.title==='string'&&['missing','info','human'].includes(x.kind)).map(x=>({id:text(x.id,20),title:text(x.title,150),kind:x.kind,state:['open','prepared','verified','not_applicable'].includes(x.state)?x.state:'open',checkedAt:text(x.checkedAt,40)}))};
}
export function syncWorkflow(previous,result,now=new Date().toISOString()){
 const w=cleanWorkflow(previous);if(!result)return w;
 const checks=new Map(result.checks.map(x=>[taskKey(x),x]));
 const old=new Map(w.tasks.map(x=>[taskKey(x),x]));
 const tasks=result.checks.filter(x=>['missing','info','human'].includes(x.status)).map(x=>({id:x.id,title:x.title,kind:x.status,state:old.get(taskKey(x))?.state==='prepared'?'prepared':'open',checkedAt:now}));
 for(const t of w.tasks){const c=checks.get(taskKey(t));if(c?.status==='ok')tasks.push({...t,state:'verified',checkedAt:now});else if(!c)tasks.push({...t,state:'not_applicable',checkedAt:now});}
 return {...w,tasks:tasks.slice(0,150)};
}
export function changeProgress(record,status,date,note='',now=new Date().toISOString(),today=new Date().toLocaleDateString('sv-SE')){
 if(!Object.hasOwn(PROGRESS_STATES,status))throw Error('请选择有效进度。');
 const d=calendarDate(date);if(!d||date>today)throw Error('请填写有效日期，不能晚于今天。');
 const w=cleanWorkflow(record.workflow);if(w.status===status)throw Error('进度未变化，无需重复保存。');
 return {...record,updatedAt:now,workflow:{...w,status,timeline:[...w.timeline,{status,date,at:now,note:String(note).trim().slice(0,200),source:'user'}].slice(-50)}};
}
export function setTaskPrepared(record,key,prepared){
 const w=cleanWorkflow(record.workflow),task=w.tasks.find(x=>taskKey(x)===key);
 if(!task||!['open','prepared'].includes(task.state))throw Error('该待办当前不可勾选，请重新预检。');
 return {...record,updatedAt:new Date().toISOString(),workflow:{...w,tasks:w.tasks.map(x=>taskKey(x)===key?{...x,state:prepared?'prepared':'open'}:x)}};
}
export function makeApplicationRecord(snapshot,{id,title,createdAt,now=new Date().toISOString()}={}){
 const clean=(v,n=150)=>typeof v==='string'?v.slice(0,n):'';
 const c=Object.fromEntries(Object.keys(GUIDE_FIELDS).map(k=>[k,clean(snapshot.case?.[k])]));
 const fresh=snapshot.result&&!snapshot.dirty&&!Object.keys(snapshot.pending||{}).some(k=>snapshot.pending[k]!==c[k]);
 const result=fresh?snapshot.result:null;
 return {schemaVersion:1,id:clean(id,80),title:clean(title,80)||'未命名申请',createdAt:createdAt||now,updatedAt:now,
  case:c,demo:snapshot.demo===true,
  materials:(snapshot.documents||[]).slice(0,20).map(d=>({type:clean(d.type,40),group:clean(d.group,20),amount:clean(String(d.amount??''),30),wasReviewed:d.reviewed===true&&d.readable===true})),
  lastCheck:result?{status:clean(result.status),ruleVersion:clean(result.ruleVersion,30),createdAt:clean(result.createdAt,80),checks:(result.checks||[]).slice(0,150).map(x=>({id:clean(x.id,20),title:clean(x.title),status:clean(x.status,20)}))}:null,
  workflow:snapshot.preserveWorkflow?cleanWorkflow(snapshot.workflow):syncWorkflow(snapshot.workflow,result,now),
  formalSubmission:false,handoffCompleted:false};
}
export function loadApplicationRecords(storage){
 const raw=storage.getItem(RECORDS_KEY);if(!raw)return [];
 let rows;try{rows=JSON.parse(raw);}catch{throw Error('历史记录无法解析，未覆盖原数据。可先导出备份，再清空损坏记录。');}
 if(!Array.isArray(rows)||rows.length>50||rows.some(r=>r.schemaVersion!==1||typeof r.id!=='string'||!r.id||typeof r.title!=='string'||!r.case||typeof r.case!=='object'||Array.isArray(r.case)||!Array.isArray(r.materials))||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('历史记录格式异常，未覆盖原数据。请先导出备份。');
 return rows.map(r=>makeApplicationRecord({case:r.case,documents:r.materials.map(d=>({...d,reviewed:d.wasReviewed,readable:d.wasReviewed})),demo:r.demo,result:r.lastCheck,dirty:false,workflow:r.workflow,preserveWorkflow:!!r.workflow},{id:r.id,title:r.title,createdAt:r.createdAt,now:r.updatedAt})).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
}
export function saveApplicationRecord(storage,record){
 const rows=loadApplicationRecords(storage),at=rows.findIndex(r=>r.id===record.id);
 if(at<0&&rows.length>=50)throw Error('最多保存50份申请，请先导出或删除不再需要的记录。');
 if(at<0)rows.unshift(record);else rows[at]=record;
 const json=JSON.stringify(rows);if(json.length>500000)throw Error('历史记录较多，请先导出备份并整理。');
 try{storage.setItem(RECORDS_KEY,json);}catch{throw Error('保存失败：浏览器存储不可用或空间不足。当前页面内容仍保留，可先导出。');}
 return record;
}
export function removeApplicationRecord(storage,id){
 const rows=loadApplicationRecords(storage);storage.setItem(RECORDS_KEY,JSON.stringify(rows.filter(r=>r.id!==id)));
}
export const GUIDE_FIELDS={campus:'所属校区',scene:'就诊场景',hospital:'就诊医院',visitDate:'就诊日期',endDate:'就诊结束日期',medicine:'是否包含药品',channel:'办理方式',electronic:'是否使用打印电子票据',checkOver500:'单项检查费是否超过500元',specialDrug:'是否涉及个人部分负担特殊药品',expensiveMaterial:'是否涉及单项≥1000元贵重材料',isNewStudent:'是否为新生',fiscal:'票据财政监制标识',referralUntil:'转诊单载明截止日',diseaseMatch:'专科限定病种是否匹配',emergencyAdmission:'诊断证明是否含急诊收住院内容',physical:'新生入学体检是否合格'};
export function guideQuestions(c,acknowledged=[],phase='facts',docs=[],hospitals=[]){
 const fields=phase==='facts'?['campus','scene','hospital','visitDate','endDate',...(['inpatient','emergency_inpatient'].includes(c.scene)?[]:['medicine']),'channel','electronic','checkOver500','specialDrug','expensiveMaterial','isNewStudent']:[];
 if(phase==='materials'){
  if(docs.some(d=>d.type==='receipt'&&d.reviewed))fields.push('fiscal');
  if(docs.some(d=>d.type==='referral'&&d.reviewed))fields.push('referralUntil');
  if(c.scene==='emergency_inpatient')fields.push('emergencyAdmission');
  const h=hospitals.find(h=>h[1]===c.hospital?.trim());if(h?.[2].includes('专科'))fields.push('diseaseMatch');
  if(c.isNewStudent==='yes'&&['ordinary','inpatient'].includes(c.scene))fields.push('physical');
 }
 return fields.filter(k=>!acknowledged.includes(k)&&(!c[k]||c[k]==='unknown'||(['visitDate','endDate','referralUntil'].includes(k)&&!calendarDate(c[k])))).slice(0,2);
}
export function validateGuideAnswer(field,value,c={},now=new Date()){
 if(value==='__unsure__')return ['hospital','visitDate','endDate','referralUntil'].includes(field)?'请填写能核对的信息，暂不清楚时可先查看材料清单。':'';
 if(!value||value==='unknown')return '请先选择或填写；不确定时请选择“暂不确定”。';
 if(['visitDate','endDate','referralUntil'].includes(field)){
  const d=calendarDate(value);if(!d)return '请输入真实日历日期。';
  if(field!=='referralUntil'&&d>now)return '日期在未来，请核对。';
  if(field==='endDate'&&calendarDate(c.visitDate)&&d<calendarDate(c.visitDate))return '结束日期不能早于就诊日期。';
 }
 return '';
}
export function guideDiff(previous,current){
 if(!previous)return {resolved:[],noLongerApplicable:[]};
 const key=x=>x.id+'|'+x.title,now=new Map(current.checks.map(x=>[key(x),x]));
 return {resolved:previous.checks.filter(x=>x.status!=='ok'&&now.get(key(x))?.status==='ok').map(x=>x.title),noLongerApplicable:previous.checks.filter(x=>x.status!=='ok'&&!now.has(key(x))).map(x=>x.title)};
}
export function guideReadiness(c,docs,result,dirty,pending={}){
 if(Object.keys(pending).some(k=>pending[k]!==c[k]))return {state:'pending',title:'先确认候选信息',canExport:false};
 if(!result)return {state:'not_checked',title:'尚未运行预检',canExport:false};
 if(dirty)return {state:'stale',title:'信息或材料已变，请重新预检',canExport:false};
 if(docs.some(d=>!d.reviewed||!d.readable||d.type==='unknown'))return {state:'materials_pending',title:'仍有材料待核对，请先完成待办',canExport:true};
 if(result.counts.info||result.counts.missing)return {state:'todo',title:'先处理待办，再准备投递',canExport:true};
 if(result.counts.human)return {state:'human',title:'材料已完成可检查项目，仍需人工确认',canExport:true};
 return {state:'checked',title:'已完成本系统可检查项目',canExport:true};
}
const inpatient=s=>['inpatient','emergency_inpatient'].includes(s);
const urgent=s=>['emergency','vacation','emergency_inpatient'].includes(s);
// Reject malformed dates and calendar rollovers (e.g. February 30).
function calendarDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const [y,m,d]=value.split('-').map(Number),date=new Date(value+'T00:00:00');
 return y>0&&Number.isFinite(date.getTime())&&date.getFullYear()===y&&date.getMonth()===m-1&&date.getDate()===d?date:null;
}
export function required(c){
 const needs=[['receipt',inpatient(c.scene)?'R031':'R024'],['detail',inpatient(c.scene)?'R032':'R025']];
 if(['ordinary','inpatient'].includes(c.scene))needs.push(['referral','R003']);
 if(['inpatient','emergency_inpatient'].includes(c.scene))needs.push(['diagnosis','R033']);
 if(c.scene==='practice')needs.push(['department','R051']);
 if(c.scene==='suspended')needs.push(['suspension','R023']);
 if(c.medicine==='yes'&&!inpatient(c.scene))needs.push(['prescription','R027']);
 if(c.channel==='drop'&&!inpatient(c.scene))needs.push(['application','R016']);
 if(c.electronic==='yes')needs.push(['commitment','R017']);
 return needs;
}
// Expense screening uses source-backed names, never total bill amount as reimbursable amount.
export const EXPENSE_POLICIES=[
 ['R052','挂号及服务费用','挂号费|特护费|出诊费|卫生费|病历费|担架费|押瓶费|中药煎药费|煎药费|催乳用药费|陪护费|就医路费|急救车费|救护车费|会诊费'],
 ['R053','咨询、保险及特需费用','医疗咨询费|医疗保险费|特诊费|特需.{0,8}费|特需门诊|气功费'],
 ['R054','体检、预防及不育费用','体检(?!中心|科)|健康体检|体检套餐|预防服药|预防接种|疫苗接种|接种费|乙肝疫苗|HPV疫苗|流感疫苗|不育症(?:检查|治疗)|不孕不育(?:检查|治疗)'],
 ['R055','整容矫形健美费用','整容|美容(?!科|中心)|健美(?:治疗|手术|器具|费)|矫形(?:手术|治疗|器具)|生理缺陷'],
 ['R057','磁疗用品','磁疗鞋|磁疗背心|降压手表'],
 ['R061','美容矫形等具体项目','雀斑|粉刺|面部色素沉着|黑斑|痣痦|割治单眼皮|打耳眼|平疣|面膜|美容性洁齿|白发治疗|染发|O型腿|X型腿|先天性斜颈|腋臭|兔唇|六指|正畸|口吃|对眼|斜眼|镶牙|补眼|配眼镜|验光|矫形鞋|畸形鞋垫|假肢|拐杖|钢背心|钢围腰|钢头颈|助听器|健脑器|胃托|肾托|阴囊托|子宫托|疝气带|护膝带|人造肛门袋|按摩器|药枕|药垫'],
 ['R056','会议期间费用','(?:参加|各类|学术|会议期间).{0,8}会议|会议期间'],
 ['R058','特定伤残情形','(?:打架|斗殴|酗酒|自杀|交通事故|医疗事故).{0,12}(?:致伤|受伤|伤残|导致|造成)'],
 ['R059','出国相关情形','出国(?:探亲|考察|进修|讲学)'],
 ['R060','范围外项目待核实','目录外药品|医保目录外|自费药|公费医疗范围外']
];
export function scanExpenseItems(doc){
 const items=[];if(!doc)return items;const manual=typeof doc.expenseText==='string'&&!!doc.expenseText.trim(),text=manual?doc.expenseText:doc.text;if(typeof text!=='string')return items;
 let page=1;const feeDoc=['receipt','detail'].includes(doc.type);
 for(const [index,raw]of text.slice(0,45000).split(/\r?\n/).entries()){
  const pageMatch=raw.match(/【第(\d+)页】/);if(pageMatch){page=Number(pageMatch[1]);continue;}
  const line=raw.normalize('NFKC').replace(/\s+/g,'');if(!line||/^(?:须知|材料清单|报销说明|仅供参考)/.test(line))continue;
  for(const [ruleId,category,pattern]of EXPENSE_POLICIES){
   if(!feeDoc&&!['R056','R058','R059'].includes(ruleId))continue;
   if(feeDoc&&/^(?:医院|机构|科室|地址|就诊科室|开票单位)[:：]/.test(line))continue;
   const matches=line.match(new RegExp(pattern,'g'))||[];
   for(const term of new Set(matches)){
    const pos=line.indexOf(term),before=line.slice(Math.max(0,pos-8),pos),after=line.slice(pos+term.length);
    if(/(?:未收取|未收|非|无|不含|取消|免收|否认|排除)$/.test(before)||/^(?:免收|未收|取消|[:：]?[-－]\d)/.test(after)||/^(?:[:：]?0(?:\.0{1,2})?)(?:元|$|[|,，;；])/.test(after))continue;
    const contextual=['R056','R058','R059','R060'].includes(ruleId)||/会诊|不育|矫形|粉刺|雀斑|验光/.test(term);
    items.push({ruleId,category,term,page,manual,line:index+1,excerpt:line.slice(Math.max(0,pos-12),Math.min(line.length,pos+term.length+30)),kind:contextual?'context':'listed'});
   }
  }
 }
 return items.slice(0,100);
}
export function expenseSignals(doc){return [...new Map(scanExpenseItems(doc).map(x=>[x.ruleId+'|'+x.kind,{ruleId:x.ruleId,kind:x.kind}])).values()];}

export function evaluate(c,docs,hospitals,now=new Date()){
 const checks=[];
 const add=(id,title,status,detail,comparison)=>checks.push({id,title,status,detail,...(comparison?{comparison}:{})});
 for(const [i,d]of docs.entries()){
  const matches=scanExpenseItems(d),signals=Array.isArray(d.expenseSignals)?d.expenseSignals:[];
  const ids=new Set([...matches.map(x=>x.ruleId),...signals.filter(x=>['listed','context'].includes(x.kind)&&EXPENSE_POLICIES.some(p=>p[0]===x.ruleId)).map(x=>x.ruleId)]);
  for(const id of ids){const policy=EXPENSE_POLICIES.find(p=>p[0]===id),evidence=matches.filter(x=>x.ruleId===id);const detail=evidence.length?evidence.slice(0,5).map(x=>`${x.manual?'手动核对项目':'识别文字第'+x.page+'页'}第${x.line}行（已去空格）「${x.excerpt}」`).join('；'):'本地识别已提示该类费用，请查看原件核对。';
   add(id,`第${i+1}份材料费用范围：${policy[1]}`,'human',`${detail}。${id==='R052'&&evidence.some(x=>x.term==='会诊费')?'会诊费存在因病情需要、医院提出并按市标准收费的例外，需核实条件。':id==='R060'?'没有完整费用目录，不能仅凭“自费”或名称断定最终报销范围。':'报销规则对该类项目设有不报销限制，请核对实际收费性质及适用条件。'}${!d.reviewed||!d.readable?'材料尚未核对完整，识别仅供提示。':''}不扣减整张票据，也不自动计算报销款。`);
  }
 }
 const canonical=s=>{const v=String(s||'').normalize('NFKC').replace(/\s/g,'');return ({'北京大学第三医院':'北医三院','北京海淀医院':'海淀医院','海淀医院(医联体)':'海淀医院'})[v]||v;};
 const materialHospitals=[];
 docs.forEach((d,i)=>{
  const field=d.fields?.hospital;
  const value=field?.value||d.hospital||'';
  const confirmed=field?field.confirmed===true:d.hospitalConfirmed===true;
  if(!value){if(field)add('R004',`第${i+1}份材料医院核对`,'info','未可靠识别材料医院，请查看原件并手动填写确认；不按表单医院自动补全。');return;}
  if(!confirmed){add('R004',`第${i+1}份材料医院核对`,'info',`识别医院“${value}”尚未确认，请对照原件核对。${c.hospital&&canonical(value)!==canonical(c.hospital)?'识别值与表单医院不同，暂不判定实际就诊医院。':''}`);return;}
  materialHospitals.push(canonical(value));
  if(!c.hospital)add('R004',`第${i+1}份材料医院一致性`,'info','请先填写本次就诊医院，再核对材料。');
  else if(canonical(value)!==canonical(c.hospital))add('R004',`第${i+1}份材料医院一致性`,'human',`医院不匹配：本次表单为“${c.hospital}”，材料确认医院为“${value}”。请核对是否选错医院或混入其他就诊材料，修正后重新预检；不据此直接拒绝报销。`,{kind:'hospital',leftLabel:'本次表单',left:c.hospital,rightLabel:'材料已确认',right:value});
  else add('R004',`第${i+1}份材料医院一致性`,'ok','申请人已确认的材料医院与表单医院一致（仅核对名称，不代表凭证验真或审批通过）。');
 });
 if(new Set(materialHospitals).size>1)add('R004','材料医院相互一致性','human','本次材料包含不同的已确认医院，请按实际就诊分组或拆分申请并人工核实。');
 const has=t=>docs.some(d=>d.type===t&&d.reviewed&&d.readable);
 if(!c.campus||c.campus==='unknown')add('R001','所属校区','info','请确认所属校区，不把未填写当作其他校区。');
 else if(c.campus!=='中关村校区')add('R001','适用校区','human','本助手适用于中关村校区；其他校区请咨询校医院，不代表学校不予报销。');
 else add('R001','在校生待遇','ok','按项目已确认口径，在校生享受公费医疗待遇；具体费用另按规则核对。');
 if(!SCENES[c.scene])add('R018','就诊场景','info','请确认就诊场景。');
 if(!['drop','counter'].includes(c.channel))add('R014','办理方式','info','请确认办理方式，不根据空白值推定门诊投单或现场办理。住院办理渠道需向校医院核实。');
 for(const [field,id,title]of [['electronic','R017','打印电子票据情况'],['checkOver500','R043','单项检查费情况'],['specialDrug','R044','特殊药品情况'],['expensiveMaterial','R047','贵重材料情况'],['isNewStudent','R009','新生情况']])if(!['yes','no'].includes(c[field]))add(id,title,'info','请在就诊信息中确认；不确定时可向校医院咨询，不把未知当作“否”。');
 for(const [type,id] of required(c)) add(id,TYPES[type],has(type)?'ok':'missing',has(type)?'已提供并由申请人确认类型、可读性及内容。':'请上传并确认材料；仅上传未确认的文件不会视为已核对。');
 if(urgent(c.scene)&&!inpatient(c.scene))add('R029','急诊证明',has('emergency')||has('diagnosis')?'ok':'missing','急诊需提供急诊病历或诊断证明，不因无转诊单直接阻断。');
 if(c.scene==='practice')add('R051','实习／实践就医证明',has('diagnosis')||has('emergency')?'ok':'missing','需医院诊断证明或病历。普通门诊免交病历不取消本特殊分支要求。');
 if(c.scene==='ordinary')add('R028','普通门诊病历','ok','普通门诊可不提供病历，不因此补件或转人工。');
 if(!inpatient(c.scene)){
  if(c.medicine==='no')add('R027','无药处方分支','human','已确认无药，需由工作人员确认，不自动免交处方。');
  if(!['yes','no'].includes(c.medicine))add('R027','药品情况','info','请确认本次费用是否含药品。');
 }
 if(c.scene==='emergency_inpatient')add('R034','急诊收住院内容',c.emergencyAdmission==='yes'?'ok':'human','诊断证明须含急诊收住院相关内容；请人工确认原件内容。');
 if(c.scene==='vacation_regular')add('R050','返家普通门诊','human','寒暑假返家期间普通门诊医药费原则上不予报销，需向校医院确认。');
 if(urgent(c.scene))add(c.scene==='vacation'?'R049':'R043','急诊专项审核','human','需按报销规则经公费医疗办公室／委员会办公室审核。仍需按学校流程办理正式审核。');
 if(inpatient(c.scene)&&c.channel==='drop')add('R014','住院投单方式','human','报销规则仅载明门诊投单方式，住院办理方式请咨询校医院。');
 const hospital=hospitals.find(h=>h[1]===c.hospital.trim());
 if(!c.hospital.trim())add('R004','就诊医院','info','请填写票据上的医院名称。');
 else if(!hospital){
  add('R041','名单外医院','human',urgent(c.scene)?'急诊还需人工核实医保定点属性和就近就医条件。':'医院不在本项目16家名单中，需人工核实；不直接认定不可报销。');
 }else{
  add('R004','医院名单','ok',`匹配：${hospital[1]}。`);
  if(hospital[2].includes('专科'))add('R039','专科限定病种',c.diseaseMatch==='yes'?'ok':'human',`该医院限定：${hospital[3]}。需确认实际诊断匹配，不能仅凭医院名称认定待遇。`);
 }
 if(docs.some(d=>d.type==='receipt'&&d.reviewed))add('R024','票据财政监制标识',c.fiscal==='yes'?'ok':'human','请核对收费票据财政部门监制标识。电子票据未说明的验真方式不自行推定。');
 if(c.checkOver500==='yes')add('R043','超过500元的单项检查','human','单项检查费超过500元须专项审核；500元整不触发本条件。');
 if(c.specialDrug==='yes')add('R044','特殊药品额外个人负担','human','涉及特殊药品另负担5%。报销规则未明示完整计算顺序，不自动估算报销款。');
 if(c.expensiveMaterial==='yes')add('R047','贵重材料额外个人负担','human','符合条件的单项≥1000元贵重材料另负担20%。报销规则未明示完整计算顺序，不自动估算报销款。');
 if(c.isNewStudent==='yes'&&['ordinary','inpatient'].includes(c.scene))add('R009','新生校外转诊体检',c.physical==='yes'?'ok':'human','新生校外转诊报销应在入学体检合格后，持转诊单和相关票据办理。');
 const visit=calendarDate(c.visitDate),end=calendarDate(c.endDate),referralUntil=calendarDate(c.referralUntil);
 let datesValid=true;
 if(c.visitDate&&!visit){add('R007','就诊日期格式','info','就诊日期不是有效日历日期，请使用YYYY-MM-DD格式并核对年月日。');datesValid=false;}
 if(visit&&visit>now){add('R007','就诊日期异常','info','就诊日期在未来，请核对。');datesValid=false;}
 if(visit&&end&&end<visit){add('R007','就诊日期顺序','info','就诊结束日期早于就诊日期，请核对后再检查报销期限。');datesValid=false;}
 if(!c.endDate)add('R007','就诊结束日期','info','请填写就诊结束日期，用于报销期限提示。');
 else if(!end)add('R007','就诊结束日期格式','info','结束日期不是有效日历日期，请使用YYYY-MM-DD格式并核对年月日。');
 else{
  if(end>now)add('R007','日期异常','info','就诊结束日期在未来，请核对。');
  else if(datesValid){const limit=new Date(end);const day=limit.getDate();limit.setDate(1);limit.setMonth(limit.getMonth()+3);const last=new Date(limit.getFullYear(),limit.getMonth()+1,0).getDate();limit.setDate(Math.min(day,last));add('R007','三个月报销期限',now>limit?'human':'ok',now>limit?'可能超过三个月，请向校医院确认逾期处理；不自动判定拒绝。':'按所填日期暂未超过三个月。月末及边界处理仍以实际办理口径为准。');}
 }
 if(has('referral')){
  if(!c.referralUntil)add('R005','转诊有效期','human','转诊期限为一个月。请填写转诊单载明的截止日，未明确时由人工确认。');
  else if(!referralUntil)add('R005','转诊截止日期格式','info','转诊截止日期不是有效日历日期，请核对。');
  else if(!c.visitDate)add('R005','转诊就诊日期','info','请填写实际校外就诊日期，与转诊单有效期核对。');
  else if(visit&&datesValid)add('R005','转诊有效期',visit>referralUntil?'human':'ok',visit>referralUntil?'就诊日期超过填写的转诊截止日，需人工确认。':'就诊日期未晚于转诊单载明截止日；转诊起始日仍需核对。');
  add('R006','转诊次数','human','需核对转诊起始日及已使用次数：门诊两次、急诊一次，同日收据算一次。转诊单已使用次数需由校医院核实。');
 }
 const bills=new Map();
 for(const d of docs.filter(d=>d.reviewed&&['receipt','detail'].includes(d.type)&&d.amount!==''&&d.amount!=null)){
  if(!Number.isFinite(Number(d.amount))||Number(d.amount)<0){add('R025','金额格式','info',`${d.name}金额无效，请修正。`);continue;}
  if(!d.group){add('R025','凭证关联','info',`${d.name}已填写金额，请填写同一笔费用的分组号。`);continue;}
  const b=bills.get(d.group)||{receipt:0,detail:0,rc:0,dc:0};b[d.type]+=Number(d.amount);b[d.type==='receipt'?'rc':'dc']++;bills.set(d.group,b);
 }
 for(const [group,b]of bills){
  if(!b.rc||!b.dc)add('R025',`费用组 ${group} 金额`,'human','缺少同组票据或明细金额，不能完成金额一致性核验。');
  else add('R025',`费用组 ${group} 金额`,Math.abs(b.receipt-b.detail)<0.005?'ok':'human',`票据合计¥${b.receipt.toFixed(2)}，明细合计¥${b.detail.toFixed(2)}。金额不一致时需人工核对，不推定报销款。`,Math.abs(b.receipt-b.detail)>=0.005?{kind:'amount',leftLabel:'同组票据合计',left:b.receipt.toFixed(2),rightLabel:'同组明细合计',right:b.detail.toFixed(2),difference:(Math.abs(Math.round(b.receipt*100)-Math.round(b.detail*100))/100).toFixed(2),group}:undefined);
 }
 if(docs.length===0)add('R018','上传材料','missing','尚未上传材料。');
 const duplicate=docs.some((d,i)=>d.fingerprint&&docs.slice(0,i).some(x=>x.fingerprint===d.fingerprint));
 if(duplicate)add('R018','重复附件','human','本次申请发现相同内容文件，请核对是否重复上传。此项不是全校发票查重。');
 const missing=checks.filter(x=>x.status==='missing'),info=checks.filter(x=>x.status==='info'),human=checks.filter(x=>x.status==='human');
 const status=info.length?'待补充信息':missing.length?'待补材料':human.length?'需人工确认':'已完成本系统可检查项目';
 return {status,checks,counts:{ok:checks.filter(x=>x.status==='ok').length,missing:missing.length,info:info.length,human:human.length},createdAt:now.toISOString(),scope:'中关村校区',ruleVersion:'v1.1',submitted:false};
}
export function detectType(text){
 // Prefer the document heading over mentions of other attachments in its body.
 for(const raw of text.split(/\r?\n/).filter(x=>x.trim()).slice(0,12)){
  const title=raw.replace(/\s+/g,'');
  if(/^(?:学生)?门诊(?:医药费)?投单申请表/.test(title))return 'application';
  if(/^电子票据报销承诺书/.test(title))return 'commitment';
  if(/^急诊病历/.test(title))return 'emergency';
  if(/^(?:药品)?处方笺/.test(title))return 'prescription';
  if(/^(?:门诊|住院)?费用明细(?:清单)?/.test(title))return 'detail';
  if(/^(?:中央)?医疗(?:门诊|住院)?收费(?:电子)?票据/.test(title))return 'receipt';
 }
 text=text.replace(/\s+/g,'');
 if(/院系证明|实习.{0,8}情况证明|社会实践.{0,8}证明/.test(text))return 'department';
 if(/承诺书/.test(text))return 'commitment';if(/投单申请|投单表/.test(text))return 'application';if(/转诊单/.test(text))return 'referral';if(/休学证明/.test(text))return 'suspension';if(/处方笺|处方明细|处方|Rp\b/.test(text))return 'prescription';if(/诊断证明/.test(text))return 'diagnosis';if(/急诊病历/.test(text))return 'emergency';if(/明细|收费清单|费用清单/.test(text))return 'detail';if(/收费票据|发票|财政票据/.test(text))return 'receipt';return 'unknown';
}
export function materialVisualState(d){
 if(d.loading)return {key:'loading',label:'识别中'};
 if(d.reviewed&&d.readable&&d.type!=='unknown')return {key:'checked',label:'已核对'};
 if(d.method==='待人工确认'||(!d.text&&!d.demo))return {key:'manual',label:'需人工识别'};
 return {key:'pending',label:'待核对'};
}
export const MATERIAL_FIELDS={hospital:'就诊医院',patientName:'患者姓名',visitDate:'就诊日期',amount:'材料合计金额（元）',invoiceNumber:'票据号码'};
export function extractMaterialFields(text,type='unknown',hospitals=[]){
 const candidates=Object.fromEntries(Object.keys(MATERIAL_FIELDS).map(k=>[k,[]]));let page=1;
 const norm=s=>s.normalize('NFKC').replace(/(?<=[\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g,'').trim();
 const push=(k,value,line)=>{if(value)candidates[k].push({value,evidence:line.slice(0,250),page});};
 for(const raw of String(text||'').slice(0,45000).split(/\r?\n/)){
  const marker=raw.match(/【第(\d+)页】/);if(marker){page=Number(marker[1]);continue;}
  const line=norm(raw);let m;
  if(hospitals.some(h=>norm(h[1])===line)||['北京大学第三医院','海淀医院','北京海淀医院'].includes(line))push('hospital',hospitals.find(h=>norm(h[1])===line)?.[1]||line,line);
  if((m=line.match(/(?:医疗机构|医院名称|就诊医院|开票单位|收款单位)(?:\([^)]*\))?\s*[:：]\s*(.+)/))){
   let v=m[1].split(/\s{2,}|[;；]|患者|姓名|科室|复核人|收款人|开票日期/)[0].trim();
   const known=hospitals.find(h=>norm(h[1])===norm(v));if(known)v=known[1];push('hospital',v,line);
  }
  if((m=line.match(/(?:患者姓名|病人姓名|姓名|交款人)\s*[:：]\s*(.+)/)))push('patientName',m[1].split(/\s{2,}|性别|年龄|交款人识别号|[;；]/)[0].trim(),line);
  if((m=line.match(/(?:就诊日期|就诊时间|门诊日期)\s*[:：]\s*(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})日?/)))push('visitDate',`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`,line);
  if(['receipt','detail'].includes(type)){
   const small=line.match(/(?:金额合计\s*)?\(小写\)\s*[:：]?\s*[¥￥]?\s*([\d,]+(?:\.\d{1,2})?)(?![\d.])/);
   if(small)push('amount',Number(small[1].replaceAll(',','')).toFixed(2),line);
   else if((m=line.match(/(?:票面金额合计|费用明细合计|金额合计|合计金额|价税合计|总金额|小写|合计)(?:\([^)]*\))?\s*[:：]?\s*[¥￥]?\s*([\d,]+(?:\.\d{1,2})?)(?![\d.])/)) && !/大写|个人支付|报销金额/.test(line))push('amount',Number(m[1].replaceAll(',','')).toFixed(2),line);
   if(type==='receipt'&&(m=line.match(/(?:票据号码|发票号码|票据号|发票号)\s*[:：]\s*([A-Za-z0-9-]+)/)))push('invoiceNumber',m[1],line);
  }
 }
 return Object.fromEntries(Object.entries(candidates).map(([key,rows])=>{const unique=[...new Map(rows.map(r=>[r.value,r])).values()];const one=unique.length===1?unique[0]:{};return [key,{value:one.value||'',evidence:one.evidence||'',page:one.page||null,ambiguous:unique.length>1,options:unique,confirmed:false}];}));
}
export function validateMaterialField(key,value){
 if(!value.trim())return '未填写的字段不能标为已确认。';
 if(value.length>150)return '字段过长，请仅填写对应值。';
 if(key==='amount'&&(!/^\d+(\.\d{1,2})?$/.test(value)||!Number.isFinite(Number(value))))return '请输入非负金额，最多两位小数。';
 if(key==='visitDate'&&!calendarDate(value))return '请输入真实日期，格式为YYYY-MM-DD。';
 return '';
}
