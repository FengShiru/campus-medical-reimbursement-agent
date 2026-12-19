"""Windows/macOS/Linux launcher. No API credentials are loaded from disk."""
import os,sys,shutil,subprocess,venv,webbrowser,threading,time,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parent
os.chdir(ROOT)
if sys.version_info<(3,11):raise SystemExit('需要Python 3.11或更新版本。')
node=ROOT/'.runtime/node/node.exe' if os.name=='nt' and (ROOT/'.runtime/node/node.exe').exists() else shutil.which('node')
if not node:raise SystemExit('需要Node.js 20+，或使用Docker版。')
version=subprocess.check_output([str(node),'--version'],text=True).strip()
if int(version.lstrip('v').split('.')[0])<20:raise SystemExit('需要Node.js 20或更新版本。')
os.environ['RUC_NODE']=str(node)
try:import PIL,pypdf,pypdfium2
except ImportError:
 env=ROOT/'.cross-venv';python=env/('Scripts/python.exe' if os.name=='nt' else 'bin/python')
 if not python.exists():venv.EnvBuilder(with_pip=True).create(env)
 subprocess.run([str(python),'-m','pip','install','-r',str(ROOT/'requirements-runtime.lock.txt')],check=True)
 raise SystemExit(subprocess.call([str(python),str(Path(__file__).resolve())],env=os.environ.copy()))
port=int(os.environ.get('REIMBURSEMENT_PORT','8765'));url=f'http://127.0.0.1:{port}'
def ready():
 opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
 for _ in range(50):
  try:
   with opener.open(url+'/api/health',timeout=1) as response:
    if response.status==200:webbrowser.open(url);return
  except OSError:time.sleep(.2)
threading.Thread(target=ready,daemon=True).start()
from server import main
raise SystemExit(main())
