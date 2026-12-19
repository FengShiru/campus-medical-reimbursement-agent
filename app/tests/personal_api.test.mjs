import {test} from 'node:test';
import assert from 'node:assert/strict';
import {VAULT_KEY,encryptCredential,decryptCredential,validateAPIKey,readVault,writeVault,setupPersonalAPI,MULTI_VAULT_KEY,encryptProfile,decryptProfile,readProfiles,writeProfile} from '../public/personal_api.js';
const providers=['deepseek','bigmodel','qwen','siliconflow'].map(id=>({id,name:id,defaultModel:id==='bigmodel'?'glm-5.4':'demo-model',models:['demo-model'],endpoint:'https://official.example/chat/completions',help:''}));
const key='sk-synthetic-key-for-local-tests-only',pass='a-long-local-test-passphrase';
test('encrypted persistence contains no key or passphrase and survives reload',async()=>{
 const disk=new Map([['history','preserved']]);const storage={getItem:k=>disk.get(k),setItem:(k,v)=>disk.set(k,v)};
 const envelope=await encryptCredential(key,pass);writeVault(storage,envelope);
 const raw=disk.get(VAULT_KEY);assert.ok(!raw.includes(key));assert.ok(!raw.includes(pass));
 assert.equal(await decryptCredential(readVault(storage),pass),key);assert.equal(disk.get('history'),'preserved');
});
test('each encryption has fresh salt, IV and ciphertext',async()=>{const a=await encryptCredential(key,pass),b=await encryptCredential(key,pass);for(const k of ['salt','iv','data'])assert.notEqual(a[k],b[k]);});
test('wrong password and modified ciphertext fail without rewriting saved data',async()=>{
 const a=await encryptCredential(key,pass),original=JSON.stringify(a);
 await assert.rejects(decryptCredential(a,'wrong-password-but-long'),/无法解锁/);
 const bytes=Buffer.from(a.data,'base64');bytes[0]^=1;
 await assert.rejects(decryptCredential({...a,data:bytes.toString('base64')},pass),/无法解锁/);assert.equal(JSON.stringify(a),original);
});
test('weak passphrase, invalid key and corrupt vault fail closed',async()=>{
 for(const x of ['', 'Bearer '+key,'***'+key,key+'\n'])assert.throws(()=>validateAPIKey(x));
 await assert.rejects(encryptCredential(key,'short'),/12/);
 assert.throws(()=>readVault({getItem:()=>'{broken'}),/无法读取/);
 assert.throws(()=>readVault({getItem:()=> 'x'.repeat(4097)}),/格式异常/);
});
test('storage quota error is reported and does not expose secrets',async()=>{
 const a=await encryptCredential(key,pass);
 assert.throws(()=>writeVault({setItem(){throw Error(key);}},a),e=>e.message.includes('保存失败')&&!e.message.includes(key));
});
test('untrusted envelope parameters cannot weaken derivation',async()=>{const a=await encryptCredential(key,pass);await assert.rejects(decryptCredential({...a,iterations:1},pass),/无法解锁/);});
test('UI lifecycle: masked inputs, save, lock, reload, wrong password, unlock and cross-tab lock',async()=>{
 const names=['document','window','localStorage','confirm','isSecureContext'];const descriptors=Object.fromEntries(names.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const disk=new Map(),events={};let clock=Date.now();const realNow=Date.now;
 class Element{constructor(tag){this.tag=tag;this.children=[];this.value='';this.textContent='';}append(...children){this.children.push(...children);}setAttribute(){}scrollIntoView(){}replaceChildren(...children){this.children=[...children];}insertBefore(child,before){this.children=this.children.filter(c=>c!==child);this.children.splice(this.children.indexOf(before),0,child);}}
 const mount=new Element('div'),storage={getItem:k=>disk.get(k)||null,setItem:(k,v)=>disk.set(k,v),removeItem:k=>disk.delete(k)};
 let api,next;
 try{
  Object.assign(globalThis,{document:{createElement:t=>new Element(t)},window:{addEventListener:(k,f)=>(events[k]??=[]).push(f)},localStorage:storage,confirm:()=>true});
  Object.defineProperty(globalThis,'isSecureContext',{configurable:true,value:true});Date.now=()=>clock;
  let unlocked=false;api=setupPersonalAPI({mount,providers,onChange:v=>unlocked=v});
  const panel=mount.children[0],inputs=panel.children[4].children.map(label=>label.children[0]),buttons=panel.children[5].children;
  assert.ok(inputs.every(i=>i.type==='password'));assert.equal(api.getKey(),null);assert.equal(unlocked,false);
  [inputs[0].value,inputs[1].value,inputs[2].value]=[key,pass,pass];await buttons[0].onclick();
  assert.equal(api.getKey(),key);assert.equal(unlocked,true);assert.ok(inputs.every(i=>i.value===''));
  const raw=storage.getItem(MULTI_VAULT_KEY);for(const f of events.pagehide)f();assert.equal(api.getKey(),null);assert.equal(storage.getItem(MULTI_VAULT_KEY),raw);
  const other=new Element('div');next=setupPersonalAPI({mount:other,providers,onChange:()=>{}});assert.equal(next.getKey(),null);
  const second=other.children[0],fields=second.children[4].children.map(x=>x.children[0]),actions=second.children[5].children;
  fields[1].value='wrong-but-long-passphrase';await actions[1].onclick();assert.equal(next.getKey(),null);assert.equal(storage.getItem(MULTI_VAULT_KEY),raw);
  fields[1].value=pass;await actions[1].onclick();assert.equal(next.getKey(),key);
  clock+=15*60*1000;assert.equal(next.getKey(),null);
  fields[1].value=pass;await actions[1].onclick();assert.equal(next.getKey(),key);
  for(const f of events.storage)f({key:VAULT_KEY});assert.equal(next.getKey(),null);
  fields[1].value=pass;const pending=actions[1].onclick();next.lock();await pending;assert.equal(next.getKey(),null);
  const selector=second.children[3].children[0].children[0];selector.value='bigmodel';selector.onchange();assert.equal(next.getKey(),null);assert.equal(next.getSelection().provider,'bigmodel');fields[1].value=pass;await actions[1].onclick();assert.equal(next.getKey(),null);assert.equal(storage.getItem(MULTI_VAULT_KEY),raw);
  selector.value='deepseek';selector.onchange();fields[1].value=pass;await actions[1].onclick();assert.equal(next.getKey(),key);next.markVerified(next.getProfile());assert.equal(next.isVerified(),true);
  const model=second.children[3].children[1].children[0];model.value='new-model';model.oninput();assert.equal(next.getProfile().model,'new-model');assert.equal(next.isVerified(),false);
 }finally{api?.lock();next?.lock();Date.now=realNow;for(const n of names){if(descriptors[n])Object.defineProperty(globalThis,n,descriptors[n]);else delete globalThis[n];}}
});

test('each provider profile authenticates provider, key and model inside ciphertext',async()=>{
 const profile={provider:'bigmodel',model:'glm-5.4',key};const encrypted=await encryptProfile(profile,pass);
 assert.deepEqual(await decryptProfile(encrypted,pass,'bigmodel'),profile);
 await assert.rejects(decryptProfile(encrypted,pass,'qwen'),/服务商不匹配/);
 await assert.rejects(decryptProfile(encrypted,'wrong-long-passphrase','bigmodel'),/无法解锁/);
 assert.ok(!JSON.stringify(encrypted).includes(key));assert.ok(!JSON.stringify(encrypted).includes('glm-5.4'));
});
test('saving a provider preserves all other encrypted profiles and business records',async()=>{
 const disk=new Map([['history','untouched']]),storage={getItem:k=>disk.get(k),setItem:(k,v)=>disk.set(k,v)};
 const a=await encryptProfile({provider:'deepseek',model:'deepseek-v4-pro',key},pass),b=await encryptProfile({provider:'qwen',model:'qwen-plus',key:key+'-two'},pass);
 writeProfile(storage,'deepseek',a);writeProfile(storage,'qwen',b);const profiles=readProfiles(storage);assert.deepEqual(profiles.deepseek,a);assert.equal((await decryptProfile(profiles.qwen,pass,'qwen')).key,key+'-two');assert.equal(disk.get('history'),'untouched');
});
test('corrupt multi-profile storage cannot be silently overwritten',async()=>{
 const disk=new Map([[MULTI_VAULT_KEY,'broken']]),storage={getItem:k=>disk.get(k),setItem:(k,v)=>disk.set(k,v)},a=await encryptProfile({provider:'qwen',model:'qwen-plus',key},pass);
 assert.throws(()=>writeProfile(storage,'qwen',a),/损坏/);assert.equal(disk.get(MULTI_VAULT_KEY),'broken');
});
test('legacy DeepSeek ciphertext remains readable but cannot be relabelled as a provider profile',async()=>{
 const a=await encryptCredential(key,pass);assert.equal(await decryptCredential(a,pass),key);await assert.rejects(decryptProfile(a,pass,'bigmodel'),/无法解锁/);
});
