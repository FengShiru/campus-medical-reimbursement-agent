"""Open the default browser only after this local app responds; no credentials."""
import argparse
import json
import time
import urllib.request
import webbrowser

def ready(port):
    try:
        opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(f'http://127.0.0.1:{port}/api/health',timeout=1) as response:
            data=json.load(response)
        return data.get('status')=='ok' and data.get('ruleVersion')=='v1.1' and data.get('deepseek',{}).get('provider')=='DeepSeek官方API'
    except Exception:return False

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8765)
    args=parser.parse_args()
    if not 1024<=args.port<=65535:raise SystemExit(1)
    for _ in range(60):
        if ready(args.port):
            webbrowser.open(f'http://127.0.0.1:{args.port}/');break
        time.sleep(.5)
