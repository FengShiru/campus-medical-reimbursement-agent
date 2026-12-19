"""Real launcher smoke test, isolated port, no API key and no paid model call."""
import json,os,socket,subprocess,time,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def main():
    with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
    env=os.environ.copy();env['REIMBURSEMENT_PORT']=str(port)
    env['RUC_PYTHON']='C:/missing/old-runtime/python.exe';env['RUC_NODE']='C:/missing/old-runtime/node.exe'
    env.pop('DEEPSEEK_API_KEY',None)
    process=subprocess.Popen(['powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File',str(ROOT/'start_deepseek.ps1')],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,creationflags=subprocess.CREATE_NO_WINDOW)
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    base=f'http://127.0.0.1:{port}'
    def request(route,body=None,headers={}):
        with opener.open(urllib.request.Request(base+route,data=body,headers=headers),timeout=60) as r:return r.read()
    try:
        for i in range(60):
            if process.poll() is not None:raise RuntimeError('Launcher exited: '+process.stderr.read().decode('utf-8',errors='replace'))
            try:health=json.loads(request('/api/health'));break
            except OSError:time.sleep(.2)
        else:raise RuntimeError('Service did not become ready')
        assert health['status']=='ok' and not health['deepseek']['configured']
        assert health['deepseek']['personalKeyRequired']
        assert b'records' in request('/')
        fixture=ROOT.parent/'outputs/模拟电子材料20组_20261204/学生使用材料/C04/PDF文字版/01_收费票据.pdf'
        data=json.loads(request('/api/extract',fixture.read_bytes(),{'X-File-Name':'fixture.pdf','Content-Type':'application/octet-stream'}))
        assert '120.00' in data['text'] and data['receipt']['success']
        png=fixture.parent.parent/'PNG图片版/01_收费票据.png'
        data=json.loads(request('/api/extract',png.read_bytes(),{'X-File-Name':'fixture.png','Content-Type':'application/octet-stream'}))
        assert data['text'] and '120' in data['text'],data['warnings']
        print(json.dumps({'realLauncher':'passed','obsoleteEnvironmentOverrides':'ignored in favor of project runtime','health':'passed','webPage':'passed','pdfExtraction':'passed','imageOCR':'passed','paidAPICalls':0}))
    finally:
        # Only terminate the exact process tree created above, never an existing user service.
        if process.poll() is None:subprocess.run(['taskkill.exe','/PID',str(process.pid),'/T','/F'],capture_output=True)
        process.communicate(timeout=10)
if __name__=='__main__':main()
