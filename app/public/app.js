import {expenseSignals,TYPES,SCENES,required,evaluate,detectType,GUIDE_FIELDS,guideQuestions,validateGuideAnswer,guideDiff,guideReadiness,RECORDS_KEY,makeApplicationRecord,loadApplicationRecords,saveApplicationRecord,removeApplicationRecord,PROGRESS_STATES,changeProgress,setTaskPrepared,MATERIAL_FIELDS,extractMaterialFields,validateMaterialField,DRAFT_KEY,makeApplicationDraft,loadApplicationDraft,saveApplicationDraft,materialVisualState} from './engine.js';
const $=s=>document.querySelector(s),el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
function lineIcon(kind){
 const paths={file:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h6',image:'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M3 16l5-5 5 5 3-3 5 5 M15 7h.01',check:'M8 3H5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-3 M8 2h8v4H8z M7 14l3 3 7-7',history:'M3 11a9 9 0 1 1 2 7 M3 4v7h7 M12 7v5l3 2',book:'M12 5c-3-2-7-2-10-1v16c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1z M12 5v16',help:'M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3 M12 18h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0'};
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const[k,v]of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.65','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(k,v);const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',paths[kind]||paths.file);svg.append(p);return svg;
}
for(const[view,kind]of Object.entries({workspace:'check',records:'history',rules:'book',guide:'help'})){const span=$(`.nav[data-view="${view}"] span`);span.replaceChildren(lineIcon(kind));span.setAttribute('aria-hidden','true');}
function renderComparison(x){
 const c=x.comparison;if(!c||!['hospital','amount'].includes(c.kind)||typeof c.left!=='string'||typeof c.right!=='string')return null;
 const box=el('div','comparison-card '+c.kind);box.setAttribute('aria-label',c.kind==='amount'?'票据与明细金额对照':'表单与材料医院对照');
 for(const side of ['left','right']){const col=el('div','comparison-value');col.append(el('span','comparison-label',c[side+'Label']),el('strong','',c.kind==='amount'?'¥'+c[side]:c[side]));box.append(col);}
 const footer=el('div','comparison-note',c.kind==='amount'?`费用组 ${c.group} · 相差 ¥${c.difference}，请回查原件`:'名称不一致 · 请核对是否选错医院或混入其他材料');box.append(footer);return box;
}
const state={docs:[],result:null,runs:[],receipts:[],demo:false,busy:false,dirty:false};
let db={rules:[],hospitals:[]};
let activeRecordId=null,activeRecordCreatedAt=null;
let draftTimer=null,draftPending=null,draftInitialized=false,draftChanged=false,draftBlocked=false,restoringDraft=false,draftMaterials=[];
const labels={ok:'已检查',missing:'需补材料',human:'需人工确认',info:'待补信息'};
const form=$('#case-form');
let chatHistory=[],pendingFields={},chatPending=false,chatGeneration=0;
let personalBackendReady=false;
let personalAPI={getKey:()=>null,open:()=>toast('个人API组件尚未载入，请重启服务并刷新网页。')};
function syncPersonalStatus(unlocked=!!personalAPI.getKey(),{selectionChanged=false}={}){
 if(selectionChanged){chatGeneration++;chatHistory=[];pendingFields={};$('#chat-log').replaceChildren();$('#chat-proposals').replaceChildren();$('#chat-proposals').hidden=true;$('#chat-consent').checked=false;$('#chat-progress').textContent='已切换平台或模型，请重新确认发送范围；之前的对话不会自动发送给新平台。';}
 const name=personalAPI.getSelection?.().name||'所选模型';$('#chat-send').textContent='发送给'+name;$('#chat-send').disabled=chatPending||!personalBackendReady||!unlocked;$('#deepseek-status').textContent=unlocked?(personalAPI.isVerified?.()?name+' · 对话可用':name+' · 已解锁'):'对话未开启';
}
$('#chat-send').disabled=true;
let guideStep=0,guideChatOpen=false,guideAcknowledged=[],guideDraft={},guideQuestionKeys=[];
const GUIDE_TITLES=['先说说这次就诊情况','确认影响报销准备的信息','按清单准备，并核对每份材料','检查待办，补充后再检查','带着准备清单办理或咨询'];
const GUIDE_DESCRIPTIONS=['可以用自己的话描述；也可以直接逐项填写，不必先读懂全部规则。','一次最多确认两项。不确定的情况会保留为待核实。','上传不等于核对通过。请查看原件并确认类型、可读性和内容。','缺材料、待补信息与人工事项分开处理，预检不会提交正式报销。','清单会保留未完成事项，不承诺审批、打款或自动联系工作人员。'];
form.addEventListener('submit',event=>event.preventDefault());
const readCase=()=>Object.fromEntries(new FormData(form));
function toast(t){$('#toast').textContent=t;$('#toast').classList.add('visible');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('visible'),4000);}
function refreshMaterialBadges(){
 for(const card of document.querySelectorAll('.upload[data-document-id]')){
  const d=state.docs.find(x=>x.id===card.dataset.documentId);if(!d)continue;const visual=materialVisualState(d),badge=card.querySelector('.material-badge');
  if(badge){badge.className='material-badge '+visual.key;badge.textContent=visual.label;}
  for(const key of ['loading','checked','pending','manual'])card.classList.toggle('state-'+key,key===visual.key);
  const summary=card.querySelector('.upload-detail>summary');if(summary)summary.textContent=visual.key==='checked'?'已核对 · 展开查看':'查看并核对这份材料';
 }
}
function markDirty(){scheduleDraft();state.dirty=true;if(state.result)$('#stale').hidden=false;refreshMaterialBadges();renderChecklist();}
function show(view){for(const s of document.querySelectorAll('.view'))s.hidden=s.id!==view;for(const b of document.querySelectorAll('.nav'))b.classList.toggle('active',b.dataset.view===view);if(view==='records')renderRecords();window.scrollTo({top:0,behavior:'smooth'});}
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>show(b.dataset.view)));
function ruleSource(r){const source=r[10].startsWith('用户')?'适用范围说明':r[10];return source+(r[11]&&r[11]!=='不适用'?` · 第${r[11]}页`:'');}
function evidence(id){
 const r=db.rules.find(r=>r[0]===id);const area=$('#evidence-content');area.replaceChildren();
 if(!r){area.append(el('p','',`未找到${id}，请查看规则库。`));}
 else{area.append(el('h3','',`${r[0]} · ${r[2]}`),el('p','',r[4].replace('本项目仅服务','本助手适用于')),el('p','muted',`来源：${ruleSource(r)}`),el('pre','',r[12]));}
 $('#evidence-dialog').showModal();
}
$('#close-evidence').onclick=()=>$('#evidence-dialog').close();
function renderChecklist(){
 const c=readCase();$('#scene-title').textContent=SCENES[c.scene]||'请选择场景';
 const list=required(c).map(([t,id])=>({title:TYPES[t],type:t,id}));
 if(['emergency','vacation'].includes(c.scene))list.push({title:'急诊病历或诊断证明',type:'emergency|diagnosis',id:'R029'});
 if(c.scene==='practice')list.push({title:'医院诊断证明或病历',type:'diagnosis|emergency',id:'R051'});
 const area=$('#checklist');area.replaceChildren();
 for(const r of list){const done=state.docs.some(d=>r.type.split('|').includes(d.type)&&d.reviewed&&d.readable);const item=el('div','checklist-item');item.append(el('span','check-symbol'+(done?' done':''),done?'✓':'待'));const text=el('div','',r.title);const b=el('button','text-btn',r.id);b.onclick=()=>evidence(r.id);text.append(el('small','',done?'已上传并确认':'待上传或确认'),b);item.append(text);area.append(item);}
 const hospital=db.hospitals.find(h=>h[1]===c.hospital.trim());$('#hospital-hint').textContent=hospital?`${hospital[2]}${hospital[2].includes('专科')?'，限定：'+hospital[3]:''}。基础比例不直接等于票据总额的报销比例。`:c.hospital?'未精确匹配名单，请按票据名称核对；名单外情况需人工确认。':'';
 renderGuide();
}
form.addEventListener('input',markDirty);form.addEventListener('change',markDirty);
function selectOptions(current){const s=el('select');for(const[k,v]of Object.entries(TYPES)){const o=el('option','',v);o.value=k;s.append(o);}s.value=current;return s;}
function materialFieldsPending(d){return d.fields&&Object.values(d.fields).some(f=>(f.value||f.ambiguous)&&!f.confirmed);}
function renderMaterialFields(d,card){
 if(!d.fields)return;
 const panel=el('details','material-fields');panel.open=true;panel.append(el('summary','','识别出的关键字段（请对照原件核对）'),el('p','muted','空白表示未可靠提取，不作推断。确认字段后，仍需核对材料类型和清晰度。姓名和票据号码不保存到历史、不自动发送给模型服务商；主动导出的预检记录含识别内容，请妥善保管。'));
 const apply=el('button','secondary','将已确认医院和就诊日期填入本次信息');
 for(const[key,labelText]of Object.entries(MATERIAL_FIELDS)){
  const f=d.fields[key],row=el('div','material-field'),label=el('label','',labelText),input=el('input'),status=el('span','field-status',f.confirmed?'已确认':f.ambiguous?'存在多个候选，请填写正确值':f.value?'待确认':'未识别，可手动填写');
  input.dataset.materialField=key;input.value=f.value;input.maxLength=150;input.placeholder=key==='visitDate'?'YYYY-MM-DD':'请核对后填写';label.append(input);row.append(label,status);
  const proofs=f.options.length?f.options.map(x=>`第${x.page}页：${x.evidence}`).join('\n'):'未找到可引用原文；手动填写不代表识别成功。';row.append(el('pre','field-evidence',proofs));
  input.oninput=()=>{f.value=input.value.trim();f.confirmed=false;d.reviewed=false;if(key==='amount'&&d.amountFromField){d.amount='';d.amountFromField=false;const a=card.querySelector('[data-amount]');if(a)a.value='';}const checked=card.querySelector('[data-review]');if(checked)checked.checked=false;status.textContent='已修改，待重新确认';apply.disabled=true;markDirty();};
  panel.append(row);
 }
 const confirm=el('button','secondary','确认以上已核对字段');confirm.onclick=()=>{
  for(const[key,f]of Object.entries(d.fields)){if(f.ambiguous&&!f.value){toast(MATERIAL_FIELDS[key]+'有多个候选，请先填写正确值。');return;}if(f.value){const error=validateMaterialField(key,f.value);if(error){toast(MATERIAL_FIELDS[key]+'：'+error);return;}}}
  for(const f of Object.values(d.fields))f.confirmed=!!f.value;
  if(['receipt','detail'].includes(d.type)&&d.fields.amount.confirmed){d.amount=d.fields.amount.value;d.amountFromField=true;}
  d.reviewed=false;markDirty();renderUploads();toast('字段已确认。请继续核对材料类型、清晰度和内容。');
 };
 apply.disabled=!['hospital','visitDate'].some(k=>d.fields[k].confirmed);
 apply.onclick=()=>{
  const patch={};for(const k of ['hospital','visitDate'])if(d.fields[k].confirmed)patch[k]=d.fields[k].value;
  if(!Object.keys(patch).length)return;
  if(patch.visitDate){const error=validateGuideAnswer('visitDate',patch.visitDate);if(error){toast(error);return;}}
  if(Object.keys(patch).some(k=>pendingFields[k]&&pendingFields[k]!==patch[k])){toast('请先处理对话中的候选信息，再填入材料字段。');return;}
  if(Object.entries(patch).some(([k,v])=>readCase()[k]&&readCase()[k]!==v)&&!confirm('已确认材料字段与本次表单不同，是否用这份材料的医院／就诊日期覆盖对应字段？其他材料不会被修改。'))return;
  for(const[k,v]of Object.entries(patch)){form.elements[k].value=v;guideAcknowledged=guideAcknowledged.filter(x=>x!==k);delete guideDraft[k];}
  markDirty();toast('已填入医院／就诊日期。就诊结束日期仍需单独确认。');
 };
 panel.append(confirm,apply);card.append(panel);
}
function renderUploads(){
 $('#doc-count').textContent=state.docs.length;const area=$('#uploads');area.replaceChildren();
 if(!state.docs.length){area.append(el('p','empty','还没有材料。你也可以先查看右侧清单。'));renderChecklist();return;}
 for(const d of state.docs){
  const card=el('article','upload'),head=el('div','upload-head'),name=el('div');name.append(el('div','filename',d.name),el('div','file-meta',d.loading?'正在读取文件，请稍候…':`${TYPES[d.type]||'待确认类型'} · ${d.demo?'模拟材料':d.text?'已提取文字':'请手动核对'}`));
  card.dataset.documentId=d.id;const visual=materialVisualState(d),fileIcon=el('div','attachment-icon');fileIcon.append(lineIcon(/\.(png|jpe?g|webp)$/i.test(d.name)?'image':'file'));const badge=el('span','material-badge '+visual.key,visual.label);badge.setAttribute('aria-live','polite');
  const remove=el('button','remove','移除');remove.disabled=d.loading;remove.onclick=()=>{if(d.url)URL.revokeObjectURL(d.url);state.docs=state.docs.filter(x=>x.id!==d.id);markDirty();renderUploads();};head.prepend(fileIcon);head.append(name,badge,remove);card.classList.add('state-'+visual.key);card.append(head);
  if(d.loading){card.append(el('p','muted','只在本机进行处理，不发送到外部服务。'));area.append(card);continue;}
  const body=el('details','upload-detail');body.open=!(d.reviewed&&d.readable);body.append(el('summary','',d.reviewed&&d.readable?'已核对 · 展开查看':'查看并核对这份材料'));
  const grid=el('div','form-grid'),typeLabel=el('label','','材料类型'),type=selectOptions(d.type);type.onchange=()=>{d.type=type.value;d.reviewed=false;if(d.text){d.fields=extractMaterialFields(d.text,d.type,db.hospitals);if(d.amountFromField){d.amount='';d.amountFromField=false;}}markDirty();renderUploads();};typeLabel.append(type);grid.append(typeLabel);
  const groupLabel=el('label','','费用组号（同笔费用填写相同号）'),group=el('input');group.value=d.group||'';group.placeholder='如 A01';group.maxLength=20;group.oninput=()=>{d.group=group.value;markDirty();};groupLabel.append(group);grid.append(groupLabel);
  if(['receipt','detail'].includes(d.type)){const amountLabel=el('label','','该份材料合计金额（元，可留空）'),amount=el('input');amount.dataset.amount='true';amount.type='number';amount.min='0';amount.step='0.01';amount.value=d.amount??'';amount.placeholder='对照原件确认';amount.oninput=()=>{d.amount=amount.value;d.amountFromField=false;d.reviewed=false;if(d.fields){d.fields.amount.value=amount.value;d.fields.amount.confirmed=false;const field=card.querySelector('[data-material-field=amount]');if(field){field.value=amount.value;field.closest('.material-field').querySelector('.field-status').textContent='已修改，待重新确认';}}markDirty();const checked=card.querySelector('[data-review]');if(checked)checked.checked=false;};amountLabel.append(amount);grid.append(amountLabel);}
  body.append(grid);
  if(['receipt','detail'].includes(d.type)){const label=el('label','expense-manual','核对费用项目（选填）'),input=el('textarea');input.rows=3;input.maxLength=6000;input.value=d.expenseText||'';input.placeholder='识别不清时，可对照原件逐行填写费用名称。填写后，费用范围检查以此内容为准；留空则使用识别文字。';input.oninput=()=>{d.expenseText=input.value;d.reviewed=false;markDirty();const checked=card.querySelector('[data-review]');if(checked)checked.checked=false;};label.append(input);body.append(label);}

  if(d.url){const a=el('a','text-btn','打开原件核对');a.href=d.url;a.target='_blank';a.rel='noopener';body.append(a);}
  if(d.text){const details=el('details'),summary=el('summary','','查看提取文字（需与原件核对）');details.append(summary,el('pre','',d.text));body.append(details);}
  renderMaterialFields(d,body);
  for(const warning of d.warnings||[])body.append(el('p','muted',warning));
  const confirm=el('div','confirm-row');
  for(const [key,label]of [['readable','原件清晰完整'],['reviewed','已核对类型、内容及填写金额']]){const l=el('label'),i=el('input');i.type='checkbox';i.checked=!!d[key];if(key==='reviewed')i.dataset.review='true';i.onchange=()=>{if(key==='reviewed'&&i.checked&&(d.type==='unknown'||materialFieldsPending(d))){i.checked=false;toast(d.type==='unknown'?'请先选择材料类型。':'请先核对并确认识别出的关键字段。');return;}d[key]=i.checked;markDirty();if(key==='reviewed')renderUploads();};l.append(i,document.createTextNode(label));confirm.append(l);}
  body.append(confirm);card.append(body);area.append(card);
 }renderChecklist();
}
async function upload(files){
 if(state.busy){toast('正在处理材料，请完成后再添加。');return;}
 if(state.docs.length+files.length>20){toast('每次申请最多20份材料。');return;}
 state.busy=true;draftMaterials=[];$('#run').disabled=true;
 for(const file of files){
  if(!/\.(pdf|png|jpe?g|webp)$/i.test(file.name)||file.size>15*1024*1024||!file.size){toast(`${file.name}：请使用15MB以内的PDF或图片。`);continue;}
  const d={id:crypto.randomUUID(),name:file.name,type:'unknown',text:'',loading:true,reviewed:false,readable:false,group:'',amount:'',url:URL.createObjectURL(file),warnings:[]};state.docs.push(d);markDirty();renderUploads();
  try{
   const buffer=await file.arrayBuffer();const hash=await crypto.subtle.digest('SHA-256',buffer);d.fingerprint=[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
   const response=await fetch('/api/extract',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(file.name)},body:buffer,signal:AbortSignal.timeout(330000)});const r=await response.json();if(!response.ok)throw Error(r.error||'文件处理失败');
   const type=detectType(r.text);Object.assign(d,{text:r.text,method:r.method,warnings:r.warnings,type,fields:extractMaterialFields(r.text,type,db.hospitals)});state.receipts.push({documentId:d.id,...r.receipt});
  }catch(e){d.method='待人工确认';d.warnings=[e.message+'。请打开原件核对后手动选择类型，或移除并重新上传。'];state.receipts.push({documentId:d.id,operation:'extract_material',success:false});}
  d.loading=false;renderUploads();
 }state.busy=false;$('#run').disabled=false;$('#files').value='';renderGuide();
}
$('#files').onchange=e=>upload([...e.target.files]);const zone=$('#dropzone');zone.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('#files').click();}};zone.ondragover=e=>{e.preventDefault();zone.classList.add('drag');};zone.ondragleave=()=>zone.classList.remove('drag');zone.ondrop=e=>{e.preventDefault();zone.classList.remove('drag');upload([...e.dataTransfer.files]);};
function renderResult(){
 const r=state.result;if(!r)return;$('#result-section').hidden=false;$('#result-title').textContent=r.status;$('#stale').hidden=!state.dirty;
 const stats=$('#result-stats');stats.replaceChildren();for(const[k,v]of Object.entries(r.counts))stats.append(el('span','stat',`${labels[k]} ${v}`));
 const area=$('#results');area.replaceChildren();area.append(el('p','expense-scope','费用范围检查针对可读取的费用名称，无法验证完整药品目录。未提示问题不代表全部费用可报销；混合收费、识别不清及特殊例外请由校医院核实。'));
 const total=r.counts.missing+r.counts.info+r.counts.human;
 $('#result-title').textContent=total?`还有 ${total} 项准备事项`:'已完成本系统可检查项目';
 for(const[status,label]of [['missing','需要补充的材料'],['info','还需要确认的信息'],['human','需要核对或人工确认'],['ok','已完成的检查']]){
  const checks=r.checks.filter(x=>x.status===status);if(!checks.length)continue;
  const group=el(status==='ok'?'details':'section','result-group');group.append(el(status==='ok'?'summary':'h3','result-group-title',`${label} · ${checks.length}`));
  for(const x of checks){const fee=/费用范围：/.test(x.title);const conflict=status==='human'&&(x.comparison||/不匹配|金额不一致|包含不同/.test(x.detail));const item=el('div',`result-item ${status}${conflict?' conflict':''}${fee?' expense-alert':''}`);item.append(el('span','status-icon',status==='ok'?'✓':conflict?'!':status==='human'?'·':'!'));const body=el('div'),title=el('h3','',x.title);title.append(el('span','status-name',fee?'费用需核实':conflict?'信息冲突':labels[status]));const b=el('button','text-btn',`依据 ${x.id}`);b.onclick=()=>evidence(x.id);body.append(title);const comparison=renderComparison(x);if(comparison)body.append(comparison);body.append(el('p','',x.detail),b);item.append(body);group.append(item);}
  area.append(group);
 }
 $('#history').textContent=state.runs.map((x,i)=>`第${i+1}次 · ${new Date(x.at).toLocaleTimeString('zh-CN')} · 补件${x.missing}项 / 待人工${x.human}项`).join('　');
 renderGuide();
}
$('#run').onclick=()=>{if(state.busy)return;if(Object.keys(pendingFields).some(k=>pendingFields[k]!==readCase()[k])){toast('请先确认识别出的信息，再检查材料。');return;}guideStep=3;state.result=evaluate(readCase(),state.docs,db.hospitals);state.dirty=false;state.runs.push({at:state.result.createdAt,...state.result.counts,status:state.result.status,checks:state.result.checks});state.receipts.push({operation:'evaluate_rules',success:true,at:state.result.createdAt,ruleVersion:'v1.1'});renderResult();$('#result-section').scrollIntoView({behavior:'smooth',block:'start'});};
function clear(){if(!state.busy)resetAutoDraft();if(state.busy){toast('材料处理中，请完成后再清空。');return;}activeRecordId=null;activeRecordCreatedAt=null;$('#record-title').value='';$('#record-save-status').textContent='';$('#record-save').textContent='保存本次申请';$('#record-restored').hidden=true;chatGeneration++;chatHistory=[];pendingFields={};$('#chat-log').replaceChildren();$('#chat-proposals').replaceChildren();$('#chat-proposals').hidden=true;$('#chat-consent').checked=false;$('#chat-input').value='';for(const d of state.docs)if(d.url)URL.revokeObjectURL(d.url);Object.assign(state,{docs:[],result:null,runs:[],receipts:[],demo:false,dirty:false});guideStep=0;guideChatOpen=false;guideAcknowledged=[];guideDraft={};form.reset();$('#demo-banner').hidden=true;$('#result-section').hidden=true;document.querySelectorAll('.step').forEach((e,i)=>e.classList.toggle('current',i===0));renderUploads();toast('本次申请已清空。');}
$('#reset').onclick=()=>{if(confirm('清空本次材料及预检记录？此操作不会删除你电脑上的原文件。'))clear();};$('#exit-demo').onclick=clear;
$('#demo').onclick=()=>{
 if(state.busy)return;if(state.docs.length&&!confirm('体验模拟申请会清空当前页面中的申请，是否继续？'))return;
 clear();state.demo=true;$('#demo-banner').hidden=false;
 const today=new Date().toLocaleDateString('sv-SE');const values={hospital:'海淀医院（医联体）',scene:'emergency',medicine:'yes',channel:'drop',electronic:'no',fiscal:'yes',visitDate:today,endDate:today,checkOver500:'no',specialDrug:'no',expensiveMaterial:'no',isNewStudent:'no'};
 for(const[k,v]of Object.entries(values))form.elements[k].value=v;
 const examples=[['模拟收费票据','receipt','示例收费票据，金额120.00元，药品费用。','120'],['模拟费用明细','detail','示例费用明细，金额120.00元。','120'],['模拟急诊病历','emergency','示例急诊病历。',''],['模拟门诊投单申请表','application','示例门诊投单申请表。','']];
 guideStep=2;form.elements.campus.value='中关村校区';state.docs=examples.map(([name,type,text,amount])=>({id:crypto.randomUUID(),name,type,text,amount,group:'A01',reviewed:true,readable:true,method:'模拟数据（非识别结果）',demo:true}));renderUploads();toast('已载入缺少药品处方的模拟申请，可开始预检。');
};
function exportData(){return {prototypeVersion:'guided-1',preparationState:guideReadiness(readCase(),state.docs,state.result,state.dirty,pendingFields).state,ruleVersion:'v1.1',demo:state.demo,case:readCase(),documents:state.docs.map(({url,loading,...d})=>d),result:state.result,runs:state.runs,toolReceipts:state.receipts,formalSubmission:false,handoffCompleted:false};}
function fresh(){if(!guideReadiness(readCase(),state.docs,state.result,state.dirty,pendingFields).canExport){toast('请先重新预检，确保导出结果与当前材料一致。');return false;}return true;}
$('#export').onclick=()=>{if(!fresh())return;const blob=new Blob([JSON.stringify(exportData(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=`报销预检记录${state.demo?'_模拟':''}_${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('#print').onclick=()=>{
 if(!fresh())return;document.querySelector('.print-only')?.remove();const summary=el('section','print-only'),c=readCase();summary.append(el('h1','',`报销准备材料清单${state.demo?'（模拟）':''}`),el('p','',`${c.campus} · ${SCENES[c.scene]} · ${c.hospital} · 就诊结束 ${c.endDate}`),el('p','',`预检时间 ${new Date(state.result.createdAt).toLocaleString('zh-CN')}；供报销准备参考，未提交正式审核。`));for(const d of state.docs)summary.append(el('p','',`${d.name}｜${TYPES[d.type]}｜${d.reviewed&&d.readable?'申请人已确认':'待确认'}`));$('#result-section').prepend(summary);window.print();
};
function renderRules(){const q=$('#rule-search').value.trim().toLowerCase(),area=$('#rule-list');area.replaceChildren();for(const r of db.rules.filter(r=>[r[0],r[2],r[4]].join(' ').toLowerCase().includes(q))){const item=el('article','rule-item'),h=el('h3','',`${r[0]} · ${r[2]}`);if(r[9].includes('参考'))h.append(el('span','reference',' 仅样式参考'));const b=el('button','text-btn','查看原文依据');b.onclick=()=>evidence(r[0]);item.append(h,el('p','',r[4].replace('本项目仅服务','本助手适用于')),el('p','rule-meta',`来源：${ruleSource(r)}`),b);area.append(item);}if(!area.children.length)area.append(el('p','muted','未找到匹配规则。'));}
$('#rule-search').oninput=renderRules;
function chatLine(role,text){const item=el('div','chat-message '+role);item.append(el('strong','',role==='user'?'你':'报销助手'),el('p','',text));$('#chat-log').append(item);}
function chatSnapshot(){return {case:readCase(),documents:state.docs.map(d=>({expenseSignals:expenseSignals(d),...Object.fromEntries(['type','reviewed','readable','group','amount','fingerprint'].map(k=>[k,d[k]])),...(d.fields?.hospital?.confirmed?{hospital:d.fields.hospital.value,hospitalConfirmed:true}:{})}))};}
$('#chat-form').onsubmit=async event=>{
 event.preventDefault();if(chatPending||state.busy)return;if(!personalBackendReady){toast('请关闭旧服务窗口，重新打开智能体以加载个人API功能。');return;}const personalProfile=personalAPI.getProfile?.();const personalKey=personalProfile?.key;if(!personalKey){personalAPI.open();toast('请先保存并解锁个人API；其他功能仍可使用。');return;}const text=$('#chat-input').value.trim();if(!text)return;if(!$('#chat-consent').checked){toast('请先阅读并勾选发送范围。');return;}
 const snapshot=chatSnapshot(),signature=JSON.stringify(snapshot),generation=chatGeneration;chatPending=true;$('#chat-send').disabled=true;$('#chat-progress').textContent='正在整理回复，请稍候…';chatLine('user',text);
 try{
  const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json','X-Personal-API-Key':personalKey,'X-Model-Provider':personalProfile.provider,'X-Model-Name':personalProfile.model},body:JSON.stringify({...snapshot,message:text,history:chatHistory.slice(-8),pendingFields,consent:true}),signal:AbortSignal.timeout(210000)});const r=await response.json();if(!response.ok)throw Error(r.error||'对话请求失败');if(generation!==chatGeneration)return;
  if(signature===JSON.stringify(chatSnapshot()))pendingFields=r.pendingFields||{};
  chatHistory.push({role:'user',content:text},{role:'assistant',content:r.reply});chatHistory=chatHistory.slice(-8);chatLine('assistant',r.reply);$('#chat-input').value='';
  for(const receipt of r.receipts||[])state.receipts.push({...receipt,source:'personal_model_tool_loop'});
  if(r.receipts?.length){const names={lookup_rules:'查询规则依据',propose_fields:'提取待确认信息',precheck:'运行材料预检'};chatLine('assistant','本轮操作：'+r.receipts.map(x=>`${names[x.tool]||'辅助检查'}（${x.success?'已完成':'未执行或未取得结果'}）`).join('、'));}
  const area=$('#chat-proposals');area.replaceChildren();area.hidden=!Object.keys(r.proposals||{}).length;
  if(!area.hidden){area.append(el('h3','','请确认识别出的信息'));for(const[k,v]of Object.entries(r.proposals)){const control=form.elements[k];if(!control)continue;const label=control.closest('label')?.firstChild?.textContent||k;const option=control.tagName==='SELECT'?[...control.options].find(o=>o.value===v)?.text:v;area.append(el('p','',`${label}：${option||v}`));}const apply=el('button','secondary','确认并写入表单');apply.onclick=()=>{if(signature!==JSON.stringify(chatSnapshot())){toast('表单或材料已变化，请重新描述，避免覆盖新信息。');return;}for(const[k,v]of Object.entries(r.proposals)){const control=form.elements[k];if(control)control.value=v;}for(const[k,v]of Object.entries(pendingFields))if(form.elements[k]?.value===v)delete pendingFields[k];area.hidden=true;markDirty();toast('信息已填入，请核对后继续检查材料。');};area.append(apply);}
  if(r.result){if(signature===JSON.stringify(chatSnapshot())){state.result=r.result;state.dirty=false;state.runs.push({at:r.result.createdAt,...r.result.counts,status:r.result.status,checks:r.result.checks});guideStep=3;renderResult();}else chatLine('assistant','请求期间表单或材料已变化，未将旧快照的预检写入当前结果，请重新检查。');}
  personalAPI.markVerified(personalProfile);$('#chat-progress').textContent='回复已完成';
 }catch(e){if(generation===chatGeneration){chatLine('assistant',e.message);$('#chat-progress').textContent='本轮未取得完整结果，仍可继续检查材料。';}}
 finally{chatPending=false;syncPersonalStatus();renderGuide();}
};
try{const [health,data]=await Promise.all([fetch('/api/health').then(r=>r.json()),fetch('/rules.json').then(r=>r.json())]);db=data;$('#connection').textContent='服务已连接';personalBackendReady=health.deepseek?.personalKeyRequired===true&&health.multiProvider===true;try{const module=await import('./personal_api.js');personalAPI=module.setupPersonalAPI({mount:$('#personal-api-mount'),onChange:syncPersonalStatus,providers:health.providers});syncPersonalStatus();if(!personalBackendReady)$('#deepseek-status').textContent='请重启服务加载个人API功能';}catch{$('#personal-api-mount').textContent='个人API组件未载入，请重启服务；其他功能仍可使用。';}for(const h of db.hospitals){const o=el('option');o.value=h[1];$('#hospital-list').append(o);}renderRules();renderUploads();}catch(e){$('#connection').textContent='暂时无法连接';$('#run').disabled=true;toast('未能载入规则或连接本机服务，请通过启动脚本运行。');}

// Guided preparation uses the same confirmed form, documents and rule engine.

function guideValue(k,v){const control=form.elements[k];return control?.tagName==='SELECT'?[...control.options].find(o=>o.value===v)?.text||v:v;}
function goGuide(step){guideStep=Math.max(0,Math.min(4,step));guideChatOpen=false;guideDraft={};scheduleDraft();renderGuide();$('#flow-position').scrollIntoView({behavior:'smooth',block:'start'});}
function guideQuestionArea(target,keys){
 const area=$(target);area.replaceChildren();
 for(const key of keys){const source=form.elements[key];if(!source)continue;const label=el('label','guided-question'),title=el('strong','',GUIDE_FIELDS[key]);label.append(title);
  let control;
  if(source.tagName==='SELECT'){
   control=el('select');const first=el('option','','请选择');first.value='';control.append(first);
   for(const option of source.options){if(!option.value||option.value==='unknown')continue;control.append(option.cloneNode(true));}
   if(!['campus','scene'].includes(key)){const unsure=el('option','','暂不确定，留待核实');unsure.value='__unsure__';control.append(unsure);}
  }else{control=source.cloneNode();control.removeAttribute('list');if(key==='hospital')control.setAttribute('list','hospital-list');}
  control.removeAttribute('id');control.name='guide_'+key;control.value=guideDraft[key]??(source.value==='unknown'?'':source.value);
  control.oninput=()=>{guideDraft[key]=control.value;scheduleDraft();$('#guided-error').textContent='';};control.onchange=control.oninput;
  label.append(control);if(key==='scene')label.append(el('small','muted','按实际就医情况选择，住院与门诊分开。'));
  if(key==='endDate')label.append(el('small','muted','用于三个月期限提示；请对照实际就诊结束日期。'));
  area.append(label);
 }
}
function commitGuideQuestions(keys){
 const values=readCase();let error='';
 for(const key of keys){const value=guideDraft[key]??(values[key]==='unknown'?'':values[key]);const issue=validateGuideAnswer(key,value,{...values,...guideDraft});if(issue){error=GUIDE_FIELDS[key]+'：'+issue;break;}}
 if(error){$('#guided-error').textContent=error;toast(error);return false;}
 for(const key of keys){let value=guideDraft[key]??values[key];if(value==='__unsure__')value=['campus','scene','channel'].includes(key)?'':'unknown';form.elements[key].value=value;if(!guideAcknowledged.includes(key))guideAcknowledged.push(key);if(pendingFields[key]===value)delete pendingFields[key];}
 guideDraft={};markDirty();return true;
}
function renderGuide(){
 if(!$('#flow-title'))return;document.body.classList.toggle('preparing',guideStep>0);const c=readCase(),pending=Object.keys(pendingFields).filter(k=>pendingFields[k]!==c[k]);
 $('#flow-position').textContent=`第${guideStep+1}步 / 共5步`;
 $('#flow-title').textContent=GUIDE_TITLES[guideStep];$('#flow-description').textContent=GUIDE_DESCRIPTIONS[guideStep];
 document.querySelectorAll('[data-step]').forEach(button=>{const active=Number(button.dataset.step)===guideStep;button.classList.toggle('current',active);if(active)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');});
 $('.chat-card').hidden=guideStep!==0&&!guideChatOpen;$('.workspace-grid').hidden=guideStep===0;
 $('#facts-section').hidden=guideStep!==1;$('#materials-section').hidden=guideStep!==2;
 $('.action-row').hidden=true;$('#result-section').hidden=guideStep!==3||!state.result;$('#guide-check-empty').hidden=guideStep!==3||!!state.result;
 $('#guide-final').hidden=guideStep!==4;$('#flow-pending').hidden=!pending.length;
 $('#flow-help').hidden=guideStep===0;$('#flow-help').textContent=guideChatOpen?'收起对话':'询问报销助手';
 $('#flow-back').disabled=guideStep===0;$('#flow-skip').hidden=guideStep!==1;
 const summary=$('#confirmed-summary');summary.replaceChildren();
 $('.checklist-card').hidden=guideStep===1;
 const known=Object.entries(GUIDE_FIELDS).filter(([k])=>c[k]&&c[k]!=='unknown');
 for(const[k]of known.slice(0,6)){summary.append(el('p','guide-fact',GUIDE_FIELDS[k]+'：'+guideValue(k,c[k])));}
 if(known.length>6){const more=el('details'),title=el('summary','','其余已确认信息（'+(known.length-6)+'项）');more.append(title);for(const[k]of known.slice(6))more.append(el('p','guide-fact',GUIDE_FIELDS[k]+'：'+guideValue(k,c[k])));summary.append(more);}
 if(!known.length)summary.append(el('p','muted','还没有确认信息；不会自动假定为普通门诊。'));
 for(const k of guideAcknowledged.filter(k=>!c[k]||c[k]==='unknown'))summary.append(el('p','muted',GUIDE_FIELDS[k]+'：已说明暂不确定，仍需核实'));
 if(c.campus&&c.campus!=='中关村校区')summary.append(el('p','scope-note','当前超出本项目覆盖，不代表学校不予报销。请向对应校区或校医院核实。'));
 guideQuestionKeys=guideQuestions(c,guideAcknowledged);
 if(guideStep===1){guideQuestionArea('#guided-questions',guideQuestionKeys);if(!guideQuestionKeys.length)$('#guided-questions').append(el('p','guide-complete','基础信息已逐项处理，可以查看材料清单。暂不确定的项目仍保留待办。'));}
 const materialKeys=guideQuestions(c,guideAcknowledged,'materials',state.docs,db.hospitals);
 const materialQuestions=$('#material-questions');materialQuestions.replaceChildren();
 if(guideStep===2&&materialKeys.length){materialQuestions.append(el('h3','','对照原件，再核对两项'));const inner=el('div');inner.id='material-question-fields';materialQuestions.append(inner);guideQuestionArea('#material-question-fields',materialKeys);const confirm=el('button','secondary','确认这组材料信息');confirm.onclick=()=>commitGuideQuestions(materialKeys);materialQuestions.append(confirm);}
 const reviewed=state.docs.filter(d=>d.reviewed&&d.readable&&d.type!=='unknown').length;
 $('#material-progress').textContent=`已添加${state.docs.length}份 · 已核对${reviewed}份 · 待核对${state.docs.length-reviewed}份`;
 if(!SCENES[c.scene])$('#material-progress').textContent+='。场景尚未确认，当前清单仅显示基础项，请先确认场景。';
 const ready=guideReadiness(c,state.docs,state.result,state.dirty,pendingFields);
 $('#print').disabled=!ready.canExport;$('#export').disabled=!ready.canExport;
 const next=$('#flow-next');next.disabled=state.busy||chatPending;
 next.textContent=['逐项确认信息',guideQuestionKeys.length?'确认这组信息':'查看材料清单','检查已准备的材料',!state.result||state.dirty?'运行本次预检':'查看准备清单',ready.canExport?'打印准备清单':'返回预检'][guideStep];
 const actions=$('#guide-next-actions');actions.replaceChildren();const resolved=$('#guide-resolved');resolved.replaceChildren();
 if(state.result){
  const diff=guideDiff(state.runs.at(-2)?.checks?{checks:state.runs.at(-2).checks}:null,state.result);
  if(diff.resolved.length)resolved.append(el('p','guide-complete','本次已解决：'+diff.resolved.join('、')));
  if(diff.noLongerApplicable.length)resolved.append(el('p','muted','适用条件发生变化，以下旧项不再适用，未计作已解决：'+diff.noLongerApplicable.join('、')));
  if(state.dirty)actions.append(el('p','scope-note','下面是上次检查结果，当前信息或材料已变化，需重新预检。'));
  for(const[status,text,step]of [['info','补充待核实信息',1],['missing','添加或核对缺少的材料',2],['human','查看人工咨询准备事项',4]]){
   if(state.result.checks.some(x=>x.status===status)){const b=el('button','secondary',text);b.onclick=()=>goGuide(step);actions.append(b);}
  }
  const manage=el('button','primary','保存并管理补件');manage.onclick=()=>{const record=saveCurrentApplication();if(record){$('#record-search').value=record.title;$('#record-status-filter').value='';show('records');}};actions.append(manage);
 }
 $('#guide-final-title').textContent=ready.title;const final=$('#guide-final-summary');final.replaceChildren();
 for(const k of ['scene','hospital','visitDate','endDate'])final.append(el('p','',GUIDE_FIELDS[k]+'：'+(c[k]?guideValue(k,c[k]):'尚未确认')));
 if(!ready.canExport)final.append(el('p','scope-note','当前没有可导出的有效快照。请先确认候选，并按当前信息重新预检。'));
 if(state.result&&!state.dirty){for(const[status,label]of [['info','待补信息'],['missing','待补材料'],['human','需人工确认']]){
  const items=state.result.checks.filter(x=>x.status===status);final.append(el('h3','',label+'（'+items.length+'项）'));for(const x of items)final.append(el('p','',x.title+'：'+x.detail+'（'+x.id+'）'));
 }
 if(state.docs.some(d=>!d.reviewed||!d.readable||d.type==='unknown'))final.append(el('p','scope-note','仍有上传材料未完成核对，不能将“已上传”当作“已核对通过”。'));
 final.append(el('p','muted','准备后按学校原有渠道办理；办理时间以当月安排为准。人工咨询可联系校医院财务室，地点和电话请查看规则R012。未自动完成交接。'));
 const source=el('button','text-btn','查看咨询地点和电话依据 R012');source.onclick=()=>evidence('R012');final.append(source);
 }
}
$('.flow-status').after($('.flow-controls'));
$('#flow-help').onclick=()=>{guideChatOpen=!guideChatOpen;renderGuide();if(guideChatOpen){$('.chat-card').scrollIntoView({behavior:'smooth'});$('#chat-input').focus();}};
$('#flow-pending-open').onclick=()=>{guideChatOpen=true;renderGuide();$('#chat-proposals').scrollIntoView({behavior:'smooth'});};
$('#flow-back').onclick=()=>goGuide(guideStep-1);$('#flow-skip').onclick=()=>goGuide(2);
$('#flow-next').onclick=()=>{
 if(guideStep===0)return goGuide(1);
 if(guideStep===1){if(Object.keys(pendingFields).some(k=>pendingFields[k]!==readCase()[k])){toast('请先核对助手候选信息。');return;}if(guideQuestionKeys.length){commitGuideQuestions(guideQuestionKeys);return;}return goGuide(2);}
 if(guideStep===2)return $('#run').click();
 if(guideStep===3){if(!state.result||state.dirty)return $('#run').click();return goGuide(4);}
 if(guideStep===4){if(guideReadiness(readCase(),state.docs,state.result,state.dirty,pendingFields).canExport)return $('#print').click();return goGuide(3);}
};
for(const b of document.querySelectorAll('[data-step]'))b.onclick=()=>goGuide(Number(b.dataset.step));
form.addEventListener('change',event=>{guideAcknowledged=guideAcknowledged.filter(k=>k!==event.target.name);renderGuide();});
renderGuide();

function currentRecord(){
 const c=readCase(),title=$('#record-title').value.trim()||[SCENES[c.scene]||'待确认场景',c.hospital,c.visitDate].filter(Boolean).join(' · ');
 const previous=activeRecordId?loadApplicationRecords(localStorage).find(r=>r.id===activeRecordId):null;
 return makeApplicationRecord({case:c,documents:state.docs,result:state.result,dirty:state.dirty,pending:pendingFields,demo:state.demo,workflow:previous?.workflow},{id:activeRecordId||crypto.randomUUID(),title,createdAt:activeRecordCreatedAt});
}
function editSavedRecord(id,edit){
 try{const latest=loadApplicationRecords(localStorage).find(r=>r.id===id);if(!latest)throw Error('记录已不存在，请刷新列表。');saveApplicationRecord(localStorage,edit(latest));renderRecords();toast('已保存到本机浏览器。');}catch(err){toast(err.message||'保存失败，未确认写入。');}
}
function renderRecordWorkflow(card,r){
 const w=r.workflow,section=el('section','record-workflow');
 section.append(el('h3','',`申请进度：${PROGRESS_STATES[w.status]}（用户自行记录）`),el('p','muted','此处不会投递材料、通知工作人员或查询学校审批与打款。进度与预检待办分别记录。'));
 const controls=el('div','progress-controls'),statusLabel=el('label','','更新进度'),select=el('select');select.setAttribute('aria-label','更新进度');
 for(const[k,v]of Object.entries(PROGRESS_STATES)){const o=el('option','',v);o.value=k;select.append(o);}select.value=w.status;statusLabel.append(select);
 const dateLabel=el('label','','实际发生日期'),date=el('input');date.type='date';date.value=new Date().toLocaleDateString('sv-SE');date.max=date.value;dateLabel.append(date);
 const noteLabel=el('label','','备注（可选，不填敏感病情）'),note=el('input');note.maxLength=200;note.placeholder='如：通知需要补充处方';noteLabel.append(note);
 const save=el('button','secondary','保存进度');save.onclick=()=>editSavedRecord(r.id,latest=>changeProgress(latest,select.value,date.value,note.value,new Date().toISOString()));
 controls.append(statusLabel,dateLabel,noteLabel,save);section.append(controls);
 if(w.timeline.length){const history=el('details'),head=el('summary','','进度变更记录');history.append(head);for(const x of [...w.timeline].reverse())history.append(el('p','',`${x.date} · ${PROGRESS_STATES[x.status]} · 用户记录${x.note?' · '+x.note:''}`));section.append(history);}
 const todo=el('details');todo.open=true;todo.append(el('summary','',`补件与核实待办 · 待处理${w.tasks.filter(x=>x.state==='open').length}项 · 待复检${w.tasks.filter(x=>x.state==='prepared').length}项`));
 todo.append(el('p','muted','勾选只表示你已准备或已咨询；必须重新上传、核对并预检，再更新这份申请，才能标为复检通过。历史待办不代表当前材料状态。'));
 if(!w.tasks.length)todo.append(el('p','muted','暂无待办记录。完成预检并保存申请后，生成缺件、待补信息和人工确认事项。'));
 const names={open:'待处理',prepared:'已准备／已咨询，待复检',verified:'保存时复检通过',not_applicable:'最近预检不再适用（不等于补齐）'};
 const advice={missing:'补充对应材料，上传后核对类型、清晰度和内容。',info:'核对并补充就诊信息，再运行预检。',human:'携带材料咨询校医院；本系统没有自动联系或完成审核。'};
 for(const t of w.tasks){const row=el('div','saved-task '+t.state),label=el('label'),box=el('input');box.type='checkbox';box.checked=['prepared','verified'].includes(t.state);box.disabled=['verified','not_applicable'].includes(t.state);box.setAttribute('aria-label',`标记已准备：${t.title}`);box.onchange=()=>editSavedRecord(r.id,latest=>setTaskPrepared(latest,t.id+'|'+t.title,box.checked));label.append(box,document.createTextNode(`${t.title} · ${names[t.state]}`));const rule=el('button','text-btn',`依据 ${t.id}`);rule.onclick=()=>evidence(t.id);row.append(label,el('p','muted',advice[t.kind]),rule);todo.append(row);}
 section.append(todo);card.append(section);
}
function renderRecords(){
 const list=$('#records-list');list.replaceChildren();$('#records-error').textContent='';
 try{
  const rows=loadApplicationRecords(localStorage),q=$('#record-search').value.trim().toLowerCase();
  const filtered=rows.filter(r=>(!$('#record-status-filter').value||r.workflow.status===$('#record-status-filter').value)&&[r.title,r.case.hospital,SCENES[r.case.scene]||''].join(' ').toLowerCase().includes(q));
  $('#records-count').textContent=`已保存${rows.length}/50份 · 当前显示${filtered.length}份`;
  if(!filtered.length)list.append(el('p','card',rows.length?'没有匹配的记录。':'还没有保存的申请。回到报销预检，填写后点击“保存本次申请”。'));
  for(const r of filtered){
   const card=el('article','card record-card');card.append(el('h2','',r.title+(r.demo?'（模拟）':'')),el('p','muted','最近保存：'+new Date(r.updatedAt).toLocaleString('zh-CN')),el('p','',`${SCENES[r.case.scene]||'场景待确认'} · ${r.case.hospital||'医院待确认'}`),el('p','',r.lastCheck?'保存时预检：'+r.lastCheck.status+'（仅历史，不是当前结果）':'草稿：未预检或保存前内容已变化'));
   renderRecordWorkflow(card,r);
   const details=el('details'),summary=el('summary','','查看保存内容');details.append(summary);
   for(const[k,v]of Object.entries(r.case))if(v&&v!=='unknown')details.append(el('p','guide-fact',GUIDE_FIELDS[k]+'：'+guideValue(k,v)));
   details.append(el('h3','','材料摘要（原件未保存）'));
   for(const d of r.materials)details.append(el('p','',`${TYPES[d.type]||'待确认类型'} · 费用组${d.group||'未填'} · 金额${d.amount||'未填'} · 保存时${d.wasReviewed?'已核对':'待核对'}`));
   if(!r.materials.length)details.append(el('p','muted','保存时没有材料。'));
   if(r.lastCheck){details.append(el('h3','','保存时的预检项'));for(const x of r.lastCheck.checks)details.append(el('p','',`${x.title}：${labels[x.status]||x.status}（${x.id}）`));}
   details.append(el('p','muted','没有保存原件、文件名、识别全文或对话。'));card.append(details);
   const buttons=el('div','result-actions'),resume=el('button','primary','继续准备'),rename=el('button','secondary','重命名'),remove=el('button','secondary','删除记录');
   resume.onclick=()=>resumeRecord(r);
   rename.onclick=()=>{
    const editor=el('div','record-rename'),input=el('input'),save=el('button','primary','保存名称'),cancel=el('button','secondary','取消');input.value=r.title;input.maxLength=80;input.setAttribute('aria-label','新的申请名称');
    save.onclick=()=>{const value=input.value.trim();if(!value){toast('名称不能为空。');return;}editSavedRecord(r.id,latest=>({...latest,title:value,updatedAt:new Date().toISOString()}));if(activeRecordId===r.id)$('#record-title').value=value;};
    cancel.onclick=()=>{editor.remove();rename.disabled=false;};editor.append(input,save,cancel);card.append(editor);rename.disabled=true;input.focus();
   };
   remove.onclick=()=>{if(!confirm('删除这份本机历史记录？此操作不会删除当前页面内容或电脑上的原件。'))return;try{removeApplicationRecord(localStorage,r.id);if(activeRecordId===r.id){activeRecordId=null;activeRecordCreatedAt=null;$('#record-save').textContent='保存为新记录';}renderRecords();toast('记录已删除。');}catch(err){toast('删除失败，原记录未确认删除。');}};
   buttons.append(resume,rename,remove);card.append(buttons);list.append(card);
  }
 }catch(err){$('#records-error').textContent=err.message||'当前浏览器无法读取历史记录。';$('#records-count').textContent='未能读取记录；不会覆盖原数据。';}
}
function resumeRecord(record){
 if(state.busy||chatPending){toast('请等待当前操作完成。');return;}
 if(!confirm('继续此记录会替换当前页面未保存的内容。只恢复表单信息，原件需重新上传，历史预检不会当作当前结果。是否继续？'))return;
 clear();activeRecordId=record.id;activeRecordCreatedAt=record.createdAt;$('#record-title').value=record.title;$('#record-save').textContent='更新这份申请';
 for(const[k,v]of Object.entries(record.case)){const control=form.elements[k];if(control)control.value=v;}
 state.demo=record.demo;state.dirty=true;state.result=null;state.docs=[];state.runs=[];state.receipts=[];
 $('#record-restored').textContent=`已恢复“${record.title}”的信息。保存时有${record.materials.length}份材料摘要，原件未保存，请重新上传、核对并预检。历史结果未沿用。`;
 $('#record-restored').hidden=false;$('#demo-banner').hidden=!state.demo;
 show('workspace');guideStep=1;renderUploads();renderGuide();toast('已恢复表单；请重新准备材料。');
}
function saveCurrentApplication(){
 if(state.busy||chatPending){toast('请等待材料或对话处理完成后再保存。');return;}
 const c=readCase();if(!Object.values(c).some(v=>v&&v!=='unknown')&&!state.docs.length){toast('请先填写本次就诊信息。');return;}
 try{const record=currentRecord();saveApplicationRecord(localStorage,record);activeRecordId=record.id;activeRecordCreatedAt=record.createdAt;$('#record-title').value=record.title;$('#record-save').textContent='更新这份申请';$('#record-save-status').textContent='已保存到本机浏览器 · '+new Date().toLocaleTimeString('zh-CN');toast('申请摘要已保存。原件需自行保管。');return record;}catch(err){$('#record-save-status').textContent='未保存成功';toast(err.message||'保存失败，可先导出当前记录。');}
}
$('#record-save').onclick=saveCurrentApplication;
$('#record-search').oninput=renderRecords;
$('#record-status-filter').onchange=renderRecords;
$('#record-new').onclick=()=>{if(state.busy||chatPending){toast('请等待当前操作完成。');return;}if(!confirm('新建申请会清空当前页面未保存的内容，已保存历史不会删除。是否继续？'))return;clear();show('workspace');};
$('#record-backup').onclick=()=>{try{const raw=localStorage.getItem(RECORDS_KEY)||'[]';const url=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=el('a');a.href=url;a.download='本机申请历史备份_'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(err){toast('无法导出浏览器历史。');}};
$('#record-delete-all').onclick=()=>{if(!confirm('清空这个浏览器内的全部申请历史？建议先导出备份。此操作不删除电脑原件和当前页面内容。'))return;try{localStorage.removeItem(RECORDS_KEY);activeRecordId=null;activeRecordCreatedAt=null;$('#record-save').textContent='保存为新记录';renderRecords();toast('本机申请历史已清空。');}catch(err){toast('清空失败，请检查浏览器存储权限。');}};

// Automatic draft is separate from explicitly saved history. Never persist files or chat.
function scheduleDraft(){
 if(!draftInitialized)return;
 draftChanged=true;clearTimeout(draftTimer);
 if(draftPending||draftBlocked){$('#draft-status').textContent='请先恢复或放弃上次草稿，再自动保存本次修改。';return;}
 $('#draft-status').textContent='草稿待保存…';draftTimer=setTimeout(flushDraft,500);
}
function flushDraft(){
 clearTimeout(draftTimer);if(!draftInitialized||!draftChanged||draftPending||draftBlocked)return;
 try{const draft=makeApplicationDraft({case:readCase(),documents:state.docs.length?state.docs:draftMaterials,demo:state.demo},{title:$('#record-title').value.trim(),linkedRecordId:activeRecordId,step:guideStep,guideDraft});saveApplicationDraft(localStorage,draft);draftChanged=false;$('#draft-status').textContent='草稿已自动保存到本机 · '+new Date().toLocaleTimeString('zh-CN');}
 catch(err){$('#draft-status').textContent=err.message||'草稿未保存成功，请手动导出。';}
}
function resetAutoDraft(){
 if(restoringDraft)return;
 clearTimeout(draftTimer);draftChanged=false;draftPending=null;draftMaterials=[];
 try{localStorage.removeItem(DRAFT_KEY);draftBlocked=false;if($('#draft-status'))$('#draft-status').textContent='当前草稿已清空；已保存申请历史仍保留。';}
 catch{draftBlocked=true;if($('#draft-status'))$('#draft-status').textContent='无法清除旧草稿，请检查浏览器存储权限。';}
 if($('#draft-recovery'))$('#draft-recovery').hidden=true;
}
const draftPanel=el('section','notice draft-panel'),draftStatus=el('p','muted');draftStatus.id='draft-status';draftStatus.setAttribute('aria-live','polite');
const draftInfo=el('details','draft-info');draftInfo.append(el('summary','','草稿会保存哪些内容？'),el('p','muted','自动保留就诊信息、材料类型、费用分组、金额摘要和步骤。不保存原件、文件名、患者姓名、票据号、识别全文、聊天或密钥。共享电脑请清空草稿和历史。'));draftPanel.append(el('strong','','你的准备进度，我们帮你留着'),draftStatus,draftInfo);
const recovery=el('div');recovery.id='draft-recovery';recovery.hidden=true;const recoveryText=el('p'),restore=el('button','secondary','恢复上次草稿'),discard=el('button','text-btn','放弃上次草稿');recovery.append(recoveryText,restore,discard);draftPanel.append(recovery);$('.record-savebar').before(draftPanel);
restore.onclick=()=>{
 if(!draftPending||state.busy||chatPending)return;
 const draft=draftPending;restoringDraft=true;try{clear();}finally{restoringDraft=false;}
 for(const[k,v]of Object.entries(draft.record.case)){const control=form.elements[k];if(control)control.value=v;}
 $('#record-title').value=draft.record.title==='未命名申请'?'':draft.record.title;
 try{const linked=loadApplicationRecords(localStorage).find(r=>r.id===draft.linkedRecordId);if(linked){activeRecordId=linked.id;activeRecordCreatedAt=linked.createdAt;$('#record-save').textContent='更新这份申请';}}catch{toast('草稿已恢复；原历史暂不可读，不会覆盖历史。');}
 state.demo=draft.record.demo;state.dirty=true;draftMaterials=draft.record.materials;guideDraft=draft.guideDraft;guideStep=draft.step;draftPending=null;draftBlocked=false;recovery.hidden=true;
 $('#demo-banner').hidden=!state.demo;$('#record-restored').hidden=false;$('#record-restored').textContent=`已恢复上次草稿。原有${draft.record.materials.length}份材料摘要：${draft.record.materials.map(d=>TYPES[d.type]||'待确认类型').join('、')||'无'}。附件未保存，请重新上传、确认字段并预检；旧结果未沿用。`;
 show('workspace');renderUploads();renderGuide();scheduleDraft();
};
discard.onclick=()=>{resetAutoDraft();if(!draftBlocked)scheduleDraft();};
try{draftPending=loadApplicationDraft(localStorage);if(draftPending){recovery.hidden=false;recoveryText.textContent='发现上次草稿：'+new Date(draftPending.updatedAt).toLocaleString('zh-CN')+'。请选择恢复或放弃，避免覆盖。';draftStatus.textContent='上次草稿等待恢复。';}else draftStatus.textContent='填写后自动保存；多份申请请另点“保存本次申请”。';}
catch(err){draftBlocked=true;recovery.hidden=false;restore.disabled=true;recoveryText.textContent=err.message;draftStatus.textContent='无法读取上次草稿，未覆盖原数据。';}
draftInitialized=true;
$('#record-title').addEventListener('input',scheduleDraft);
$('#record-save').addEventListener('click',scheduleDraft);
$('#demo').addEventListener('click',()=>{if(!state.busy)scheduleDraft();});
window.addEventListener('pagehide',flushDraft);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushDraft();});
$('.flow-memory').textContent='已填信息自动保存在本机草稿；下次打开可恢复。附件原件、聊天和识别全文不自动保存，恢复后请重新上传并预检。多份申请请主动保存到“申请记录”。';

$('#hero-start').onclick=()=>goGuide(1);
$('#hero-resume').onclick=()=>{if(draftPending){restore.click();$('#flow-position').scrollIntoView({behavior:'smooth'});}else show('records');};

// Release-only, explicit synthetic replay. Never loads credentials or private attachments.
const exampleId=new URLSearchParams(location.search).get('example');
if(exampleId){try{const samples=await fetch('/submission-cases.json').then(r=>r.json());const sample=samples.find(x=>x.id===exampleId);if(sample&&(!state.docs.length||confirm('载入模拟案例会清空当前页面申请，已保存历史不受影响。'))){clear();for(const[k,v]of Object.entries(sample.case))if(form.elements[k])form.elements[k].value=v;state.demo=true;state.docs=sample.documents.map((d,i)=>({...d,id:crypto.randomUUID(),demo:true,name:d.name||'模拟材料'+(i+1)}));$('#demo-banner').hidden=false;$('#demo-banner').firstChild.textContent='模拟演示 '+sample.id+'：'+sample.title+'。确认状态为测试预置值，非凭证验真。';guideStep=2;renderUploads();renderGuide();$('#run').click();$('#result-section').scrollIntoView({block:'start'});}}catch{toast('模拟案例载入失败，请重开课堂案例入口。');}}
