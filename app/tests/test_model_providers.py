import io,json,os,sys,unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import deepseek_agent as agent
from model_providers import PROVIDERS,select_model

class ProviderTests(unittest.TestCase):
 def test_every_provider_uses_its_fixed_destination_model_and_own_key(self):
  for provider,info in PROVIDERS.items():
   with self.subTest(provider=provider):
    selection=select_model(provider,info['defaultModel']);token=agent.MODEL_SELECTION.set(selection);key_token=agent.PERSONAL_API_KEY.set('synthetic-key-for-'+provider)
    def transport(req,timeout):
     self.assertEqual(req.full_url,info['endpoint']);self.assertEqual(req.get_header('Authorization'),'Bearer synthetic-key-for-'+provider)
     body=json.loads(req.data);self.assertEqual(body['model'],info['defaultModel']);self.assertEqual(body['tools'],agent.TOOLS);self.assertNotIn('synthetic-key',req.data.decode())
     if provider=='deepseek':self.assertEqual(body['thinking'],{'type':'disabled'})
     elif provider=='qwen':self.assertFalse(body['enable_thinking']);self.assertNotIn('thinking',body)
     else:self.assertNotIn('thinking',body);self.assertNotIn('enable_thinking',body)
     return io.BytesIO(b'{"choices":[{"message":{"content":"ok"}}]}')
    try:
     with patch.dict(os.environ,{'DEEPSEEK_API_KEY':'operator-unused'}):agent.request_model([],agent.TOOLS,transport=transport)
    finally:agent.MODEL_SELECTION.reset(token);agent.PERSONAL_API_KEY.reset(key_token)

 def test_tool_loop_and_reasoning_replay_work_for_all_four_adapters(self):
  for provider,info in PROVIDERS.items():
   with self.subTest(provider=provider):
    count=0;selection_token=agent.MODEL_SELECTION.set(select_model(provider,info['defaultModel']));key_token=agent.PERSONAL_API_KEY.set('synthetic-key-for-'+provider)
    def transport(req,timeout):
     nonlocal count
     count+=1;body=json.loads(req.data)
     if count==1:msg={'role':'assistant','content':'','reasoning_content':'synthetic reasoning for tool replay','tool_calls':[{'id':'lookup1','type':'function','function':{'name':'lookup_rules','arguments':'{"query":"普通门诊材料"}'}}]}
     else:
      prior=next(m for m in body['messages'] if m.get('tool_calls'))
      self.assertEqual(prior['reasoning_content'],'synthetic reasoning for tool replay');self.assertTrue(any(m['role']=='tool' for m in body['messages']))
      msg={'role':'assistant','content':'请核对票据和费用明细等材料，处方按有药条件准备。'}
     return io.BytesIO(json.dumps({'choices':[{'message':msg}]}).encode())
    try:
     with patch.object(agent,'open_model',side_effect=transport):result=agent.chat({'consent':True,'message':'普通门诊需要哪些材料','case':{},'documents':[]})
     self.assertEqual(count,2);self.assertEqual(result['model'],info['defaultModel']);self.assertTrue(any(r['tool']=='lookup_rules' and r['success'] for r in result['receipts']))
    finally:agent.MODEL_SELECTION.reset(selection_token);agent.PERSONAL_API_KEY.reset(key_token)

 def test_invalid_config_is_rejected(self):
  for provider,model in [('unknown','a'),('qwen',''),('qwen','a\nb'),('qwen','https://evil.test/api')]:
   with self.assertRaises(ValueError):select_model(provider,model)

 def test_redirects_are_not_followed_with_authorization(self):
  request=__import__('urllib.request',fromlist=['Request']).Request(PROVIDERS['qwen']['endpoint'],headers={'Authorization':'Bearer synthetic-key'})
  self.assertIsNone(agent.NoModelRedirect().redirect_request(request,None,302,'redirect',{},'https://other.example/api'))
