"""Local HTTP integration; no external API or real credentials are used."""
import json
import os
import sys
import threading
import unittest
import urllib.request
import urllib.error
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import server
import deepseek_agent


class HTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        cls.thread = threading.Thread(target=cls.http.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f'http://127.0.0.1:{cls.http.server_port}'
        cls.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.thread.join()

    def request(self, path, payload=None, personal_key='sk-synthetic-test-personal-key-only', provider=None, model=None):
        data = json.dumps(payload).encode() if payload is not None else None
        headers={'Content-Type': 'application/json'}
        if provider is not None:headers['X-Model-Provider']=provider
        if model is not None:headers['X-Model-Name']=model
        if path=='/api/chat' and personal_key is not None: headers['X-Personal-API-Key']=personal_key
        req = urllib.request.Request(self.base + path, data=data, headers=headers)
        with self.opener.open(req, timeout=15) as response:
            return response.read()

    def test_health_and_ui_use_deepseek(self):
        with patch.dict(os.environ, {'DEEPSEEK_API_KEY': ''}):
            health = json.loads(self.request('/api/health'))
        self.assertIn('deepseek', health)
        self.assertFalse(health['deepseek']['configured'])
        self.assertFalse(health['modelConnected'])
        html = self.request('/').decode()
        self.assertIn('发送给所选模型', html)
        self.assertIn('id="deepseek-status"', html)
        self.assertIn('health.deepseek', self.request('/app.js').decode())
        self.request('/chat.css')

    def test_missing_key_returns_actionable_error(self):
        with patch.dict(os.environ, {'DEEPSEEK_API_KEY': ''}):
            with self.assertRaises(urllib.error.HTTPError) as raised:
                self.request('/api/chat', {'consent': True, 'message': '测试'}, personal_key=None)
            self.assertEqual(raised.exception.code, 401)
            self.assertIn('个人API配置', json.loads(raised.exception.read())['error'])

    def test_no_fallback_to_operator_key(self):
        with patch.dict(os.environ, {'DEEPSEEK_API_KEY': 'operator-key-must-not-be-used'}), patch.object(deepseek_agent,'request_model') as model:
            with self.assertRaises(urllib.error.HTTPError) as raised:
                self.request('/api/chat', {'consent':True,'message':'测试'}, personal_key=None)
            self.assertEqual(raised.exception.code,401)
            model.assert_not_called()
            health=json.loads(self.request('/api/health'))
            self.assertFalse(health['deepseek']['configured'])
            self.assertTrue(health['deepseek']['personalKeyRequired'])
            self.request('/rules.json')
            self.request('/personal_api.js')

    def test_concurrent_personal_keys_are_request_scoped(self):
        from concurrent.futures import ThreadPoolExecutor
        barrier=threading.Barrier(2)
        seen=[]
        def model(messages,tools=None):
            key=deepseek_agent.PERSONAL_API_KEY.get()
            selection=deepseek_agent.MODEL_SELECTION.get()
            self.assertIn(selection['provider'],['qwen','bigmodel'])
            barrier.wait(timeout=5)
            self.assertNotIn(key,json.dumps(messages))
            seen.append(key)
            return {'choices':[{'message':{'content':'请核对材料清单。'}}]}
        keys=['sk-synthetic-only-user-one-111','sk-synthetic-only-user-two-222']
        with patch.dict(os.environ,{'DEEPSEEK_API_KEY':'operator-secret-unchanged'}), patch.object(deepseek_agent,'request_model',side_effect=model):
            with ThreadPoolExecutor(max_workers=2) as pool:
                results=list(pool.map(lambda k:self.request('/api/chat',{'consent':True,'message':'你好'},personal_key=k,provider='qwen' if k==keys[0] else 'bigmodel',model='qwen-plus' if k==keys[0] else 'glm-5.4'),keys))
            self.assertEqual(os.environ['DEEPSEEK_API_KEY'],'operator-secret-unchanged')
        self.assertCountEqual(seen,keys)
        for raw in results:
            for key in keys:self.assertNotIn(key,raw.decode())
        self.assertIsNone(deepseek_agent.PERSONAL_API_KEY.get())
        self.assertIsNone(deepseek_agent.MODEL_SELECTION.get())

    def test_unknown_provider_and_invalid_model_never_call_model(self):
        for provider,model in [('http://127.0.0.1','glm-5.4'),('qwen','https://evil.example/api'),('bigmodel','')]:
            with patch.object(deepseek_agent,'request_model') as request:
                with self.assertRaises(urllib.error.HTTPError) as raised:
                    self.request('/api/chat',{'consent':True,'message':'测试'},provider=provider,model=model)
                self.assertEqual(raised.exception.code,400)
                request.assert_not_called()

    def test_expense_summary_survives_model_tool_precheck_without_raw_text(self):
        responses=iter([
          {'choices':[{'message':{'tool_calls':[{'id':'fees','type':'function','function':{'name':'precheck','arguments':'{}'}}]}}]},
          {'choices':[{'message':{'content':'请核对挂号及特需费用。'}}]},
        ])
        def model(messages,tools):
            self.assertNotIn('PRIVATE_OCR',json.dumps(messages))
            return next(responses)
        with patch.object(deepseek_agent,'request_model',side_effect=model):
            r=json.loads(self.request('/api/chat',{'consent':True,'message':'检查当前材料','case':{'campus':'中关村校区'},'documents':[{'type':'detail','reviewed':True,'readable':True,'text':'PRIVATE_OCR','expenseSignals':[{'ruleId':'R052','kind':'listed','excerpt':'PRIVATE_OCR'},{'ruleId':'R053','kind':'listed'}]}]}))
        for code in ['R052','R053']:self.assertTrue(any(c['id']==code and c['status']=='human' for c in r['result']['checks']))

    def test_confirmed_material_hospital_reaches_real_rule_engine(self):
        responses=iter([
            {'choices':[{'message':{'content':'','tool_calls':[{'id':'hospital-check','type':'function','function':{'name':'precheck','arguments':'{}'}}]}}]},
            {'choices':[{'message':{'content':'医院不匹配，请核对材料医院与表单。'}}]},
        ])
        with patch.object(deepseek_agent,'request_model',side_effect=lambda *args:next(responses)):
            response=json.loads(self.request('/api/chat',{'consent':True,'message':'检查当前材料','case':{'campus':'中关村校区','scene':'emergency','hospital':'北医三院'},'documents':[{'type':'receipt','hospital':'海淀医院（医联体）','hospitalConfirmed':True,'reviewed':True,'readable':True}]}))
        self.assertTrue(any(c['status']=='human' and '医院不匹配' in c['detail'] for c in response['result']['checks']))
        self.assertFalse(response['formalStatus']['formalSubmission'])

    def test_mock_model_invokes_real_rule_engine_over_http(self):
        paths = json.loads((ROOT / 'runtime_paths.json').read_text(encoding='utf8'))
        responses = iter([
            {'choices': [{'message': {'content': '', 'tool_calls': [
                {'id': 'check1', 'type': 'function',
                 'function': {'name': 'precheck', 'arguments': '{}'}}]}}]},
            {'choices': [{'message': {'content': '已调用本机预检，请查看缺项。'}}]},
        ])
        with patch.dict(os.environ, {'RUC_NODE': paths['node']}), \
                patch.object(deepseek_agent, 'request_model', side_effect=lambda *args: next(responses)):
            result = json.loads(self.request('/api/chat', {
                'consent': True, 'message': '检查当前材料',
                'case': {'campus': '中关村校区', 'scene': 'ordinary'}, 'documents': []}))
        self.assertIsInstance(result['result'], dict)
        self.assertTrue(any(r['tool']=='precheck' and r['success'] for r in result['receipts']))
        self.assertFalse(result['formalStatus']['formalSubmission'])
        self.assertEqual(result['agentVersion'],deepseek_agent.AGENT_VERSION)
        self.assertIn('缺项', result['reply'])


if __name__ == '__main__':
    unittest.main()
