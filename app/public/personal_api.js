// Standard Web Crypto. Only ciphertext is persistent; no passphrase or plaintext key.
export const VAULT_KEY='campus-reimbursement.personal-api.v1';
const ITERATIONS=600000,AAD=new TextEncoder().encode(VAULT_KEY);
const b64=bytes=>btoa(String.fromCharCode(...bytes));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export function validateAPIKey(key){
 if(typeof key!=='string'||key.length<20||key.length>512||/[^\x21-\x7e]|\*/.test(key)||/^Bearer /i.test(key)||/^["']/.test(key))throw Error('请输入当前服务商的完整API密钥，不带空格、Bearer、引号或星号。');
 return key;
}
function validateEnvelope(x){
 if(!x||x.version!==1||x.iterations!==ITERATIONS||typeof x.salt!=='string'||typeof x.iv!=='string'||typeof x.data!=='string'||x.data.length>1500)throw Error('加密配置格式异常，未覆盖原数据。');
 if(unb64(x.salt).length!==16||unb64(x.iv).length!==12)throw Error('加密配置格式异常。');
 return x;
}
async function derive(pass,salt,usage){
 if(typeof pass!=='string'||pass.length<12||pass.length>128)throw Error('解锁口令需为12至128个字符，请使用不易猜测的独立口令。');
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ITERATIONS,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,usage);
}
export async function encryptCredential(key,pass){
 validateAPIKey(key);const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const derived=await derive(pass,salt,['encrypt']);
 const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:AAD},derived,new TextEncoder().encode(key));
 return {version:1,iterations:ITERATIONS,salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(bytes))};
}
export async function decryptCredential(envelope,pass){
 try{const x=validateEnvelope(envelope),derived=await derive(pass,unb64(x.salt),['decrypt']);const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(x.iv),additionalData:AAD},derived,unb64(x.data));return validateAPIKey(new TextDecoder().decode(plain));}
 catch{throw Error('无法解锁：口令不正确或加密配置已损坏。原数据未改动。');}
}
export function readVault(storage){const raw=storage.getItem(VAULT_KEY);if(!raw)return null;if(raw.length>4096)throw Error('加密配置格式异常。');try{return validateEnvelope(JSON.parse(raw));}catch{throw Error('加密配置无法读取，请检查或主动清除后重新配置。');}}
export function writeVault(storage,envelope){validateEnvelope(envelope);try{storage.setItem(VAULT_KEY,JSON.stringify(envelope));}catch{throw Error('加密保存失败：浏览器存储不可用或已满，原配置未改动。');}}

export const MULTI_VAULT_KEY='campus-reimbursement.personal-api.providers.v2';
const IDS=['deepseek','bigmodel','qwen','siliconflow'];
const PROFILE_AAD=new TextEncoder().encode(MULTI_VAULT_KEY);
export function validateProfile(x){
 if(!x||!IDS.includes(x.provider)||typeof x.model!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._/:@-]{0,159}$/.test(x.model)||x.model.includes('://'))throw Error('请选择受支持的服务商，并填写有效的完整模型ID。');
 return {provider:x.provider,model:x.model,key:validateAPIKey(x.key)};
}
export async function encryptProfile(profile,pass){
 const payload=validateProfile(profile),salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),derived=await derive(pass,salt,['encrypt']);
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:PROFILE_AAD},derived,new TextEncoder().encode(JSON.stringify(payload)));
 return {version:1,iterations:ITERATIONS,salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(data))};
}
export async function decryptProfile(envelope,pass,provider){
 try{const x=validateEnvelope(envelope),derived=await derive(pass,unb64(x.salt),['decrypt']),plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(x.iv),additionalData:PROFILE_AAD},derived,unb64(x.data)),profile=validateProfile(JSON.parse(new TextDecoder().decode(plain)));if(profile.provider!==provider)throw Error();return profile;}
 catch{throw Error('无法解锁：口令不正确、配置损坏或服务商不匹配。原数据未改动。');}
}
export function readProfiles(storage){
 const raw=storage.getItem(MULTI_VAULT_KEY);if(!raw)return {};
 try{if(raw.length>20000)throw Error();const x=JSON.parse(raw);if(x.version!==2||!x.profiles||Array.isArray(x.profiles)||typeof x.profiles!=='object')throw Error();for(const [id,envelope]of Object.entries(x.profiles)){if(!IDS.includes(id))throw Error();validateEnvelope(envelope);}return x.profiles;}
 catch{throw Error('多平台加密配置损坏，未覆盖原数据。请保留原配置后检查浏览器存储。');}
}
export function writeProfile(storage,provider,envelope){
 if(!IDS.includes(provider))throw Error('不支持该服务商。');validateEnvelope(envelope);const profiles=readProfiles(storage);profiles[provider]=envelope;
 try{storage.setItem(MULTI_VAULT_KEY,JSON.stringify({version:2,profiles}));}catch{throw Error('加密保存失败，原配置未改动。');}
}
export function setupPersonalAPI({mount,onChange,providers}){
 if(!Array.isArray(providers)||!providers.length||providers.some(p=>!IDS.includes(p.id)))throw Error('请重启服务加载多平台配置。');
 const el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
 let active=null,timer=null,expires=0,busy=false,generation=0,verified=false;
 const panel=el('details');panel.className='api-panel';panel.id='personal-api-panel';const summary=el('summary','对话设置 · 连接你的模型'),status=el('p'),note=el('p','各平台分别加密保存密钥，解锁口令不保存。刷新或关闭后需重新解锁，15分钟自动锁定；配置与切换不调用模型。密钥仅在发送时用于安全调用所选服务商，不进入对话、申请历史或导出文件。');note.className='muted';
 const inputs=el('div');inputs.className='api-inputs';
 const selection=el('div');selection.className='api-selection';const providerLabel=el('label','选择API服务商'),providerInput=el('select');providerInput.id='api-provider';
 for(const p of providers){const o=el('option',p.name);o.value=p.id;providerInput.append(o);}providerInput.value=providers[0].id;providerLabel.append(providerInput);
 const modelLabel=el('label','模型ID（可修改，请按平台控制台填写）'),modelInput=el('input'),suggestions=el('datalist');modelInput.id='api-model';modelInput.setAttribute('list','api-model-options');modelInput.maxLength=160;suggestions.id='api-model-options';modelLabel.append(modelInput,suggestions);
 const destination=el('p');destination.className='api-destination';selection.append(providerLabel,modelLabel,destination);
 function field(text,name){const label=el('label',text),input=el('input');input.type='password';input.autocomplete='off';input.spellcheck=false;input.name=name;input.maxLength=name==='personal-api-key'?512:128;label.append(input);inputs.append(label);return input;}
 const keyInput=field('所选平台的API密钥','personal-api-key'),passInput=field('解锁口令（至少12个字符）','personal-api-pass'),repeatInput=field('首次保存／更换时，再输入一次口令','personal-api-repeat');
 const actions=el('div');actions.className='api-actions';const save=el('button','加密保存并解锁'),unlock=el('button','解锁所选平台'),lockButton=el('button','立即锁定'),forget=el('button','清除所选平台密钥');for(const b of [save,unlock,lockButton,forget]){b.type='button';b.className='secondary';actions.append(b);}save.className='primary';
 const error=el('p');error.setAttribute('role','alert');error.className='api-error';panel.append(summary,status,note,inputs,actions,error,selection);mount.append(panel);panel.insertBefore(selection,inputs);
 function wipe(){keyInput.value='';passInput.value='';repeatInput.value='';}
 function selected(){return providers.find(p=>p.id===providerInput.value);}
 function render(selectionChanged=false){status.textContent=active?`${selected().name} / ${active.model} · 已解锁 · ${verified?'已取得模型回复':'待验证连接'}`:'对话未解锁；上传、识别、预检、草稿和历史均可正常使用。';status.className=active?'api-status unlocked':'api-status';lockButton.disabled=!active;onChange(!!active,{selectionChanged});}
 function lock(selectionChanged=false){generation++;active=null;verified=false;expires=0;clearTimeout(timer);wipe();render(selectionChanged===true);}
 function activate(profile){const changed=modelInput.value!==profile.model;active=profile;modelInput.value=profile.model;verified=false;expires=Date.now()+15*60*1000;clearTimeout(timer);timer=setTimeout(()=>lock(),15*60*1000);wipe();render(changed);}
 function describe(){const p=selected();modelInput.value=p.defaultModel;suggestions.replaceChildren();for(const name of p.models||[]){const o=el('option');o.value=name;suggestions.append(o);}destination.textContent=`接收方：${p.name}。${p.help} 仅支持文本对话且支持工具调用的模型；调用费用由该平台密钥账户承担。`;error.textContent='';}
 providerInput.onchange=()=>{lock(true);describe();};modelInput.oninput=()=>{generation++;verified=false;if(active){try{active=validateProfile({...active,model:modelInput.value.trim()});}catch{lock(true);return;}}render(true);};
 async function act(mode){
  if(busy)return;if(!globalThis.isSecureContext||!globalThis.crypto?.subtle){error.textContent='密钥功能需要HTTPS或localhost安全页面，其他功能不受影响。';return;}
  busy=true;error.textContent='';save.disabled=unlock.disabled=true;const currentGeneration=generation,provider=providerInput.value;
  try{
   const pass=passInput.value;
   if(mode==='save'){
    const profile=validateProfile({provider,model:modelInput.value.trim(),key:keyInput.value.trim()||active?.key});if(pass!==repeatInput.value)throw Error('两次解锁口令不一致。');
    if(readProfiles(localStorage)[provider]&&!confirm('替换所选平台的加密配置？其他平台及申请历史不受影响。'))return;
    const envelope=await encryptProfile(profile,pass);if(currentGeneration!==generation)return;writeProfile(localStorage,provider,envelope);activate(profile);
   }else{
    const envelope=readProfiles(localStorage)[provider];let profile;
    if(envelope)profile=await decryptProfile(envelope,pass,provider);
    else if(provider==='deepseek'&&readVault(localStorage))profile={provider,model:selected().defaultModel,key:await decryptCredential(readVault(localStorage),pass)};
    else throw Error('所选平台尚未配置，请填写对应密钥并加密保存。');
    if(currentGeneration!==generation)return;activate(profile);
   }
  }catch(e){error.textContent=e.message||'配置未完成。';}finally{busy=false;save.disabled=unlock.disabled=false;wipe();}
 }
 save.onclick=()=>act('save');unlock.onclick=()=>act('unlock');lockButton.onclick=()=>lock();
 forget.onclick=()=>{if(!confirm('清除所选平台的个人API配置？其他平台和申请历史不受影响。'))return;try{const profiles=readProfiles(localStorage);delete profiles[providerInput.value];localStorage.setItem(MULTI_VAULT_KEY,JSON.stringify({version:2,profiles}));if(providerInput.value==='deepseek')localStorage.removeItem(VAULT_KEY);lock();error.textContent='已清除所选平台配置。';}catch{error.textContent='清除失败，原配置未覆盖。';}};
 window.addEventListener('storage',e=>{if([VAULT_KEY,MULTI_VAULT_KEY,null].includes(e.key))lock();});window.addEventListener('pagehide',()=>lock());describe();render();
 return {getKey(){return this.getProfile()?.key||null;},getProfile(){if(active&&Date.now()>=expires)lock();return active?{...active}:null;},isVerified:()=>verified,markVerified(profile){if(active&&profile.provider===active.provider&&profile.model===active.model&&profile.key===active.key){verified=true;render();}},lock,open(){panel.open=true;panel.scrollIntoView({behavior:'smooth',block:'center'});},setModel(){},getSelection(){return {provider:providerInput.value,model:modelInput.value.trim(),name:selected().name};}};
}
