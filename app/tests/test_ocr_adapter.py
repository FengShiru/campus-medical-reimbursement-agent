import unittest,sys
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import ocr_adapter
class OCRAdapterTests(unittest.TestCase):
 def test_posix_chinese_ocr(self):
  replies=[SimpleNamespace(stdout=b'List of available languages:\nchi_sim\neng\n'),SimpleNamespace(stdout='挂号费10元'.encode())]
  with patch.object(ocr_adapter.os,'name','posix'),patch.object(ocr_adapter.shutil,'which',return_value='/usr/bin/tesseract'),patch.object(ocr_adapter.subprocess,'run',side_effect=replies) as run:
   text,method=ocr_adapter.recognize('/tmp/test.png')
   self.assertIn('挂号费',text);self.assertIn('Tesseract',method);self.assertIn('chi_sim+eng',run.call_args.args[0])
 def test_missing_tool_fails_explicitly(self):
  with patch.object(ocr_adapter.os,'name','posix'),patch.object(ocr_adapter.shutil,'which',return_value=None):
   with self.assertRaises(RuntimeError):ocr_adapter.recognize('/tmp/test.png')
 def test_missing_language_fails_explicitly(self):
  with patch.object(ocr_adapter.os,'name','posix'),patch.object(ocr_adapter.shutil,'which',return_value='tesseract'),patch.object(ocr_adapter.subprocess,'run',return_value=SimpleNamespace(stdout=b'osd\n')):
   with self.assertRaises(RuntimeError):ocr_adapter.recognize('/tmp/test.png')
