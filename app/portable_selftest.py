"""Portable launcher, local HTTP, PDF, OCR and rule bridge checks; no model calls."""
import os,sys,json,socket,subprocess,time,urllib.request,urllib.error
from pathlib import Path
ROOT=Path(__file__).resolve().parent
with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
env=os.environ.copy();env['REIMBURSEMENT_PORT']=str(port)
for k in ['DEEPSEEK_API_KEY','PYTHONHOME','PYTHONPATH','RUC_PYTHON','RUC_NODE']:env.pop(k,None)
process=subprocess.Popen(['powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File',str(ROOT/'start_deepseek.ps1')],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,creationflags=subprocess.CREATE_NO_WINDOW)
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}));base=f'http://127.0.0.1:{port}'
def request(route,data=None,headers=None):
 with opener.open(urllib.request.Request(base+route,data=data,headers=headers or {}),timeout=60) as r:return r.read()
checks={}
try:
 for _ in range(60):
  if process.poll() is not None:raise RuntimeError('Launcher stopped before ready')
  try:health=json.loads(request('/api/health'));break
  except OSError:time.sleep(.2)
 else:raise RuntimeError('Startup timeout')
 assert health['release']=='R1-cross-platform';checks['release']=health['release'];checks['launcher_without_key']=True
 assert b'app.js' in request('/');assert b'A01' in request('/classroom.html');checks['UI_and_cases']=True
 for ext in ['pdf','png']:
  reply=json.loads(request('/api/extract',(ROOT/f'tests/fixtures/sample.{ext}').read_bytes(),{'X-File-Name':'synthetic.'+ext,'Content-Type':'application/octet-stream'}))
  checks[ext]={'success':bool(reply['text']),'method':reply['method'],'warnings':reply['warnings']}
  if ext=='pdf':assert '120.00' in reply['text']
 try:request('/api/chat',json.dumps({'consent':True,'message':'test'}).encode(),{'Content-Type':'application/json'})
 except urllib.error.HTTPError as e:assert e.code==401;checks['no_key_chat_blocked']=True
 payload={'case':{'campus':'中关村校区','hospital':'海淀医院（医联体）'},'documents':[{'type':'detail','text':'挂号费10元','reviewed':True,'readable':True}]}
 node=ROOT/'.runtime/node/node.exe';run=subprocess.run([str(node),str(ROOT/'rule_bridge.mjs')],input=json.dumps(payload).encode(),capture_output=True,cwd=ROOT,check=True)
 result=json.loads(run.stdout);assert any(c['id']=='R052' for c in result['checks']);checks['rule_bridge_fee_check']=True;checks['paid_model_calls']=0;checks['python_prefix']=sys.prefix
finally:
 if process.poll() is None:subprocess.run(['taskkill.exe','/PID',str(process.pid),'/T','/F'],capture_output=True)
 process.communicate(timeout=10)
(ROOT/'portable-selftest-result.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(checks,ensure_ascii=False))
