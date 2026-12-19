import unittest,sys,json,os,io,urllib.error
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import deepseek_agent
def reply(content='',calls=None):return {'choices':[{'message':{'content':content,'tool_calls':calls or []}}],'usage':{'prompt_tokens':2,'completion_tokens':1}}
def call(name,args):return {'id':'tool_1','type':'function','function':{'name':name,'arguments':json.dumps(args)}}
class Tests(unittest.TestCase):
 def payload(self):return {'consent':True,'message':'帮我检查','case':{'campus':'中关村校区','hospital':'北医三院'},'documents':[]}
 def test_consent_required(self):
  with self.assertRaises(ValueError):deepseek_agent.chat({'message':'你好'},provider=lambda *a:reply('你好'))
 def test_missing_key(self):
  with patch.dict(os.environ,{'DEEPSEEK_API_KEY':''}):
   with self.assertRaises(ValueError):deepseek_agent.request_model([],[])
 def test_scoped_key_is_only_in_authorization_header(self):
  personal='sk-synthetic-personal-request-test'
  token=deepseek_agent.PERSONAL_API_KEY.set(personal)
  def transport(req,timeout):
   self.assertEqual(req.full_url,'https://api.deepseek.com/chat/completions')
   self.assertEqual(req.get_header('Authorization'),'Bearer '+personal)
   self.assertNotIn(personal,req.data.decode())
   return io.BytesIO(b'{"choices":[]}')
  try:
   with patch.dict(os.environ,{'DEEPSEEK_API_KEY':'operator-never-use'}):deepseek_agent.request_model([],[],transport=transport)
  finally:deepseek_agent.PERSONAL_API_KEY.reset(token)
  self.assertIsNone(deepseek_agent.PERSONAL_API_KEY.get())
 def test_business_code_is_preserved_without_echoing_provider_text(self):
  error=urllib.error.HTTPError('https://api.deepseek.com',401,'Unauthorized',{},io.BytesIO(b'{"error":{"code":"401","message":"DO_NOT_ECHO_SECRET"}}'))
  with patch.dict(os.environ,{'DEEPSEEK_API_KEY':'test-only-not-a-real-key'}),patch('deepseek_agent.open_model',side_effect=error):
   with self.assertRaises(RuntimeError) as raised:deepseek_agent.request_model([],[])
  self.assertIn('401',str(raised.exception));self.assertIn('鉴权失败',str(raised.exception));self.assertNotIn('SECRET',str(raised.exception))
 def test_401_without_json_is_safe(self):
  error=urllib.error.HTTPError('https://api.deepseek.com',401,'Unauthorized',{},io.BytesIO(b'not-json'))
  with patch.dict(os.environ,{'DEEPSEEK_API_KEY':'test-only'}),patch('deepseek_agent.open_model',side_effect=error):
   with self.assertRaises(RuntimeError) as raised:deepseek_agent.request_model([],[])
  self.assertIn('HTTP 401',str(raised.exception));self.assertIn('DeepSeek',str(raised.exception))
 def test_plain_401_does_not_claim_business_code_missing(self):
  error=urllib.error.HTTPError('https://api.deepseek.com',401,'Unauthorized',{},io.BytesIO(b'{"error":{"code":401}}'))
  with patch.dict(os.environ,{'DEEPSEEK_API_KEY':'test-only'}),patch('deepseek_agent.open_model',side_effect=error):
   with self.assertRaises(RuntimeError) as raised:deepseek_agent.request_model([],[])
  self.assertIn('业务码 401',str(raised.exception));self.assertNotIn('未取得具体业务码',str(raised.exception))
 def test_masked_key_rejected_without_request(self):
  with patch.dict(os.environ,{'DEEPSEEK_API_KEY':'abc****xyz'}),patch('deepseek_agent.open_model') as request:
   with self.assertRaises(ValueError):deepseek_agent.request_model([],[])
   request.assert_not_called()
 def test_diagnostic_transport_receives_official_request(self):
  seen=[]
  def transport(req,timeout):
   seen.append((req.full_url,json.loads(req.data),timeout));return io.BytesIO(b'{"choices":[{"message":{"content":"OK"}}]}')
  with patch.dict(os.environ,{'DEEPSEEK_API_KEY':'fake-test-only'}):deepseek_agent.request_model([{'role':'user','content':'test'}],[],diagnostic=True,transport=transport)
  self.assertEqual(seen[0][0],'https://api.deepseek.com/chat/completions');self.assertNotIn('tools',seen[0][1]);self.assertEqual(seen[0][1]['max_tokens'],16)
 def test_balance_error(self):
  error=urllib.error.HTTPError('https://api.deepseek.com',402,'Payment Required',{},io.BytesIO(b'{}'))
  with patch.dict(os.environ,{'DEEPSEEK_API_KEY':'test-only'}),patch('deepseek_agent.open_model',side_effect=error):
   with self.assertRaises(RuntimeError) as raised:deepseek_agent.request_model([],[])
  self.assertIn('余额不足',str(raised.exception))
 def test_normal_request_includes_tools_and_disables_thinking(self):
  seen=[]
  def transport(req,timeout):
   seen.append((req, json.loads(req.data)))
   return io.BytesIO(b'{"choices":[{"message":{"content":"OK"}}]}')
  with patch.dict(os.environ,{'DEEPSEEK_API_KEY':'fake-test-only','DEEPSEEK_MODEL':'deepseek-v4-pro'}):
   deepseek_agent.request_model([{'role':'user','content':'test'}],deepseek_agent.TOOLS,transport=transport)
  req,body=seen[0]
  self.assertEqual(req.full_url,'https://api.deepseek.com/chat/completions')
  self.assertEqual(req.get_header('Authorization'),'Bearer fake-test-only')
  self.assertEqual(body['model'],'deepseek-v4-pro')
  self.assertEqual(body['thinking'],{'type':'disabled'})
  self.assertEqual(body['tools'],deepseek_agent.TOOLS)
  self.assertEqual(body['tool_choice'],'auto')
 def test_proposal_not_applied(self):
  p=self.payload();responses=iter([reply(calls=[call('propose_fields',{'fields':{'medicine':'no','notAllowed':'x'}})]),reply('请确认')]);r=deepseek_agent.chat(p,provider=lambda *a:next(responses));self.assertEqual(r['proposals'],{'medicine':'no'});self.assertNotIn('medicine',p['case']);self.assertIsNone(r['result'])
 def test_actual_precheck_function_called(self):
  responses=iter([reply(calls=[call('precheck',{})]),reply('需补充')]);seen=[]
  def check(c,d):seen.append(c);return {'status':'待补充信息'}
  r=deepseek_agent.chat(self.payload(),provider=lambda *a:next(responses),checker=check);self.assertEqual(len(seen),1);self.assertEqual(r['result']['status'],'待补充信息');self.assertTrue(r['receipts'][0]['success'])
 def test_proposal_blocks_premature_check(self):
  responses=iter([reply(calls=[call('propose_fields',{'fields':{'medicine':'yes'}}),call('precheck',{})]),reply('请确认')]);r=deepseek_agent.chat(self.payload(),provider=lambda *a:next(responses),checker=lambda *a:self.fail('should not execute'));self.assertIsNone(r['result'])
 def test_rule_source(self):
  responses=iter([reply(calls=[call('lookup_rules',{'query':'R027'})]),reply('无药转人工')]);messages=[]
  def provider(m,t):messages.append(json.loads(json.dumps(m)));return next(responses)
  deepseek_agent.chat(self.payload(),provider=provider);self.assertIn('R027',messages[-1][-1]['content']);self.assertIn('source',messages[-1][-1]['content'])
 def test_unknown_tool_rejected(self):
  responses=iter([reply(calls=[call('pay_money',{})]),reply('不能付款')]);r=deepseek_agent.chat(self.payload(),provider=lambda *a:next(responses));self.assertFalse(r['receipts'][0]['success'])
 def test_max_rounds(self):
  r=deepseek_agent.chat(self.payload(),provider=lambda *a:reply(calls=[call('lookup_rules',{'query':'R001'})]));self.assertEqual(len(r['receipts']),3);self.assertIn('上限',r['reply'])
 def test_private_raw_content_not_forwarded(self):
  p=self.payload();p['documents']=[{'type':'receipt','name':'PRIVATE_NAME','text':'PRIVATE_TEXT','url':'PRIVATE_URL'}];seen=[]
  def provider(m,t):seen.append(str(m));return reply('好')
  deepseek_agent.chat(p,provider=provider);self.assertNotIn('PRIVATE_',seen[0])
if __name__=='__main__':unittest.main()
