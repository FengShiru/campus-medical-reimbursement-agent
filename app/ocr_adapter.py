"""Local OCR adapters for Windows and cross-platform Tesseract."""
import os,json,shutil,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parent

def recognize(image):
 if os.name=='nt':
  run=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',str(ROOT/'ocr.ps1'),'-ImagePath',str(image)],capture_output=True,timeout=35,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  if run.returncode:raise RuntimeError('本机OCR暂不可用')
  text=json.loads(run.stdout.decode('utf-8-sig',errors='replace').strip()).get('text','')
  method='Windows本机OCR'
 else:
  executable=shutil.which('tesseract')
  if not executable:raise RuntimeError('未安装Tesseract，可手动核对或使用Docker版')
  languages=subprocess.run([executable,'--list-langs'],capture_output=True,timeout=10,check=True).stdout.decode('utf8',errors='replace').splitlines()
  chosen=[x for x in ['chi_sim','eng'] if x in [l.strip() for l in languages]]
  if not chosen:raise RuntimeError('未找到中文或英文识别语言包')
  run=subprocess.run([executable,str(image),'stdout','-l','+'.join(chosen),'--psm','6'],capture_output=True,timeout=35,check=True)
  text=run.stdout.decode('utf8',errors='replace').strip();method='Tesseract本机OCR'
 if not text:raise RuntimeError('未识别到文字')
 return text,method
