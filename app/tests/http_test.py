import json, urllib.request, urllib.error, io
from PIL import Image,ImageDraw,ImageFont
from reportlab.pdfgen import canvas

base='http://127.0.0.1:8765'
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def req(path,**kw):
    return opener.open(urllib.request.Request(base+path,**kw),timeout=60)
for path in ['/','/app.js','/engine.js','/styles.css','/rules.json','/api/health','/source/student.pdf']:
    r=req(path);assert r.status==200;print('GET',path,r.status)
assert len(json.loads(req('/rules.json').read())['hospitals'])==16
try:req('/api/extract',method='POST',data=b'x',headers={'X-File-Name':'bad.exe'})
except urllib.error.HTTPError as e:assert e.code==400;print('Unsupported type rejected')
try:req('/api/extract',method='POST',data=b'x',headers={'X-File-Name':'test.pdf','Origin':'https://other.example'})
except urllib.error.HTTPError as e:assert e.code==403;print('Cross-origin rejected')
pdf=io.BytesIO();c=canvas.Canvas(pdf);c.drawString(50,750,'SYNTHETIC INVOICE - Amount 120.00 - Test document only');c.save()
r=json.loads(req('/api/extract',method='POST',data=pdf.getvalue(),headers={'X-File-Name':'test.pdf'}).read());assert '120.00' in r['text'];assert r['receipt']['success'];print('PDF extraction confirmed')
im=Image.new('RGB',(1500,450),'white');draw=ImageDraw.Draw(im);font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',52);draw.text((60,70),'模拟收费票据 120.00元',fill='black',font=font);draw.text((60,180),'仅为原型测试 不是真实医疗材料',fill='black',font=font);b=io.BytesIO();im.save(b,format='PNG')
r=json.loads(req('/api/extract',method='POST',data=b.getvalue(),headers={'X-File-Name':'synthetic.png'}).read());print('IMAGE OCR:',json.dumps(r,ensure_ascii=False));assert r['text'] or r['warnings'];print('HTTP tests complete')
