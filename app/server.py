"""Local reimbursement prototype with optional consented DeepSeek calls; no persistent cases."""
import json, os, sys, time, tempfile, subprocess, urllib.parse, socket
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from threading import BoundedSemaphore
import deepseek_agent
from model_providers import catalog,select_model
from ocr_adapter import recognize

ROOT=Path(__file__).resolve().parent
PUBLIC=ROOT/'public'
LIMIT=15*1024*1024
OCR_LOCK=BoundedSemaphore(2)

def extract(payload,suffix):
    result={'text':'','method':'','warnings':[],'pages':0}
    with tempfile.TemporaryDirectory(prefix='ruc_precheck_') as temp:
        file=Path(temp)/('document'+suffix);file.write_bytes(payload)
        images=[]
        if suffix=='.pdf':
            from pypdf import PdfReader
            reader=PdfReader(file)
            result['pages']=len(reader.pages)
            if len(reader.pages)>8: raise ValueError('单份PDF最多8页，请拆分后上传。')
            texts=[p.extract_text() or '' for p in reader.pages]
            import pypdfium2 as pdfium
            for i,text in enumerate(texts):
                if len(text.strip())<15:
                    with pdfium.PdfDocument(file) as doc:
                        image=Path(temp)/f'page_{i}.png';doc[i].render(scale=1.8).to_pil().save(image);images.append((i,image))
            result['method']='PDF文本提取'
        else:
            from PIL import Image,ImageOps
            with Image.open(file) as im:
                if im.width*im.height>35_000_000:raise ValueError('图片过大，请缩小至3500万像素以内。')
                im=ImageOps.exif_transpose(im).convert('RGB');im.thumbnail((2400,2400));image=Path(temp)/'image.png';im.save(image)
            images=[(0,image)];texts=[''];result['pages']=1
        for i,image in images:
            try:
                with OCR_LOCK:
                    text,method=recognize(image)
                texts[i]=text;result['method']=method+('＋PDF文本' if suffix=='.pdf' else '')
            except Exception:
                result['warnings'].append(f'第{i+1}页未取得OCR文字，请人工查看并确认材料；不视为识别通过。')
        result['text']='\n\n'.join(f'【第{i+1}页】\n{t}' for i,t in enumerate(texts))[:45000]
        if not any(t.strip() for t in texts):result['text']='';result['method']='待人工确认'
    return result

class Handler(BaseHTTPRequestHandler):
    def log_message(self,fmt,*args):
        # Do not log uploaded filenames, text, or personal medical details.
        pass
    def send(self,code,data,mime='application/json; charset=utf-8'):
        body=json.dumps(data,ensure_ascii=False).encode() if isinstance(data,(dict,list)) else data
        self.send_response(code);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('X-Frame-Options','DENY')
        self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        self.end_headers();self.wfile.write(body)
    def local(self):
        allowed={f'127.0.0.1:{self.server.server_port}',f'localhost:{self.server.server_port}'}
        return self.headers.get('Host') in allowed and self.headers.get('Origin',f'http://127.0.0.1:{self.server.server_port}') in {f'http://{h}' for h in allowed}
    def do_GET(self):
        if not self.local():return self.send(403,{'error':'仅允许本机访问。'})
        route=urllib.parse.urlsplit(self.path).path
        if route=='/api/health':return self.send(200,{'release':'R1-cross-platform','status':'ok','mode':'规则预检＋多平台个人API对话','modelConnected':False,'deepseek':{**deepseek_agent.config(),'configured':False,'personalKeyRequired':True},'multiProvider':True,'providers':catalog(),'ocr':'Windows OCR / Tesseract（按运行平台）','ruleVersion':'v1.1','storage':'浏览器草稿与历史；个人API密钥仅加密保存在用户浏览器'})
        if route=='/source/student.pdf':return self.send(200,(ROOT.parent/'学生报销医药费规则.pdf').read_bytes(),'application/pdf')
        names={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/engine.js':'engine.js','/styles.css':'styles.css','/chat.css':'chat.css','/rules.json':'rules.json','/personal_api.js':'personal_api.js','/submission-cases.json':'submission-cases.json','/classroom.html':'classroom.html','/classroom.css':'classroom.css'}
        if route not in names:return self.send(404,{'error':'页面不存在'})
        file=PUBLIC/names[route]
        mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8'}[file.suffix]
        return self.send(200,file.read_bytes(),mime)
    def do_POST(self):
        if not self.local():return self.send(403,{'error':'仅允许本机同源请求。'})
        if self.path=='/api/chat':
            try:
                personal_key=self.headers.get('X-Personal-API-Key','').strip()
                if not personal_key:return self.send(401,{'error':'请先在网页“个人API配置”中保存并解锁自己的密钥；其他功能仍可使用。'})
                if not 20<=len(personal_key)<=512 or any(ord(c)<33 or ord(c)>126 for c in personal_key) or '*' in personal_key or personal_key.lower().startswith('bearer ') or personal_key.startswith(('"',"'")):
                    return self.send(400,{'error':'个人API密钥格式异常，请输入完整密钥本身。'})
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=100000:return self.send(413,{'error':'对话请求过大。'})
                payload=json.loads(self.rfile.read(size))
                provider=self.headers.get('X-Model-Provider','deepseek')
                model=self.headers.get('X-Model-Name','') or (deepseek_agent.config()['model'] if provider=='deepseek' else '')
                selection=select_model(provider,model)
                token=deepseek_agent.PERSONAL_API_KEY.set(personal_key)
                selection_token=deepseek_agent.MODEL_SELECTION.set(selection)
                try:return self.send(200,deepseek_agent.chat(payload))
                finally:
                    deepseek_agent.PERSONAL_API_KEY.reset(token)
                    deepseek_agent.MODEL_SELECTION.reset(selection_token)
            except ValueError as e:return self.send(400,{'error':str(e)})
            except RuntimeError as e:return self.send(502,{'error':str(e)})
            except Exception:return self.send(502,{'error':'对话服务未取得有效结果，本机预检仍可使用。'})
        if self.path!='/api/extract':return self.send(404,{'error':'接口不存在'})
        try:
            size=int(self.headers.get('Content-Length','0'))
            if not 0<size<=LIMIT:return self.send(413,{'error':'单文件大小需在0—15MB之间。'})
            name=urllib.parse.unquote(self.headers.get('X-File-Name',''))
            suffix=Path(name).suffix.lower()
            if suffix not in {'.pdf','.png','.jpg','.jpeg','.webp'}:return self.send(400,{'error':'仅支持PDF、PNG、JPG和WebP文件。'})
            payload=self.rfile.read(size)
            if len(payload)!=size:raise ValueError('文件上传不完整')
            start=time.monotonic();result=extract(payload,suffix)
            result['receipt']={'operation':'extract_material','success':bool(result['text']),'elapsedSeconds':round(time.monotonic()-start,2),'externalUpload':False}
            return self.send(200,result)
        except ValueError as e:return self.send(400,{'error':str(e)})
        except Exception:return self.send(422,{'error':'无法读取文件或识别工具失败。请检查文件，或在页面中人工确认；本次不计为识别成功。'})

def main():
    port=int(os.environ.get('REIMBURSEMENT_PORT','8765'))
    try:server=ThreadingHTTPServer((os.environ.get('REIMBURSEMENT_BIND','127.0.0.1'),port),Handler)
    except OSError:
        print(f'端口{port}已被占用。若不是本原型，请设置REIMBURSEMENT_PORT后重试。');return 1
    server.daemon_threads=True
    print(f'报销预检原型已启动：http://127.0.0.1:{port}',flush=True)
    print('仅本机访问。对话需在网页配置并解锁个人API；其他功能无需密钥。未连接正式报销系统。',flush=True)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
    return 0
if __name__=='__main__':sys.exit(main())
