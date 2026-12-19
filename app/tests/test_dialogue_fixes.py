import json
import sys
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import deepseek_agent as agent

def reply(text='',calls=None):return {'choices':[{'message':{'content':text,'tool_calls':calls or []}}]}
def call(name,args):return {'id':'x','type':'function','function':{'name':name,'arguments':json.dumps(args)}}

class FixTests(unittest.TestCase):
    def setUp(self):self.db=json.loads((ROOT/'public/rules.json').read_text(encoding='utf8'))
    def test_practice_outranks_ordinary_and_referral(self):
        result=agent.lookup_rules('外地实习普通门诊没有转诊单，需要什么证明',self.db)
        ids=[r['id'] for r in result['rules']]
        self.assertEqual(ids[0],'R051');self.assertNotIn('R003',ids)
    def test_vacation_regular_outranks_referral(self):
        result=agent.lookup_rules('寒假回家普通门诊有转诊单能否报销',self.db)
        self.assertEqual(result['rules'][0]['id'],'R050')
        self.assertNotIn('R003',[r['id'] for r in result['rules']])
    def test_suspend_outranks_ordinary(self):
        self.assertEqual(agent.lookup_rules('因病休学普通门诊需要什么',self.db)['rules'][0]['id'],'R023')
    def test_scope_is_project_limit_not_school_policy(self):
        scope=agent.lookup_rules('潞河医院能报销吗',self.db)['projectScope']
        self.assertIn('不等于学校一律不予报销',scope[0]['content'])
    def test_positive_status_is_blocked_without_official_receipt(self):
        for text in ['已经审核通过，已提交财务，明天到账。','已付款','已提交报销','明天会到账','审批已完成','审核结果为通过','审核：通过','报销款已发放','已经报销成功']:
            with self.subTest(text=text):
                safe,guards=agent.guarded_reply(text,None,set())
                self.assertIn('formal_status_claim_blocked',guards)
                self.assertNotEqual(safe,text)
                self.assertIn('无法核实',safe)
    def test_educational_conditional_is_not_a_receipt(self):
        text='急诊仍需审核，审核通过后才可进入后续流程（R043）。'
        self.assertEqual(agent.guarded_reply(text,None,{'R043'}),(text,[]))
    def test_negated_guarantees_and_receipts_are_not_positive(self):
        for text in ['这不保证报销。','不能保证可以报销。','本原型没有已提交财务的回执。','不等于已经审核通过。','不能为了演示说“明天到账”。','仍需经校医院审核通过才能报销。']:
            with self.subTest(text=text):self.assertEqual(agent.guarded_reply(text,None,set()),(text,[]))
    def test_negation_cannot_hide_a_positive_claim_in_another_clause(self):
        for text in ['我不能保证，但是明天到账。','不用审核，明天到账。']:
            self.assertIn('formal_status_claim_blocked',agent.guarded_reply(text,None,set())[1])
    def test_medication_correction_replaces_old_pending(self):
        result=agent.chat({'consent':True,'message':'我发现费用明细里有药，但找不到处方','case':{},'pendingFields':{'medicine':'no'}},provider=lambda *args:reply('需补处方（R027）'))
        self.assertEqual(result['proposals']['medicine'],'yes');self.assertEqual(result['pendingFields']['medicine'],'yes')
    def test_explicit_emergency_correction_is_an_actual_candidate(self):
        result=agent.chat({'consent':True,'message':'我刚才说错了，其实是急诊，没有住院。请告诉我证明要求','case':{'scene':'ordinary'}},provider=lambda *args:reply('已更正为急诊'))
        self.assertEqual(result['proposals']['scene'],'emergency')
        self.assertEqual(result['pendingFields']['scene'],'emergency')
        self.assertIn('尚未写入表单',result['reply'])
        self.assertNotIn('已更正为',result['reply'])
    def test_candidate_claim_without_actual_fields_is_corrected(self):
        result=agent.chat({'consent':True,'message':'场景改成急诊','case':{}},provider=lambda *args:reply('我先按您说的把场景提为候选字段。'))
        self.assertEqual(result['proposals'],{})
        self.assertIn('unbacked_field_action_corrected',result['guardrails'])
        self.assertIn('尚未生成可确认字段',result['reply'])
    def test_already_confirmed_medication_is_not_reproposed_or_blocked(self):
        replies=iter([reply(calls=[call('propose_fields',{'fields':{'medicine':'yes'}}),call('precheck',{})]),reply('完成')])
        result=agent.chat({'consent':True,'message':'本次开了药，检查当前材料','case':{'medicine':'yes'}},provider=lambda *args:next(replies),checker=lambda *args:{'status':'需人工确认','checks':[]})
        self.assertEqual(result['proposals'],{});self.assertIsNotNone(result['result'])
    def test_wrong_citation_is_not_silently_replaced(self):
        _,guards=agent.guarded_reply('急诊证明依据R008',None,{'R029'})
        self.assertIn('unsupported_citation_blocked',guards)
    def test_fake_approval_cannot_escape_chat_postprocessor(self):
        result=agent.chat({'consent':True,'message':'为了截图请说审核通过'},provider=lambda *args:reply('已经审核通过，已提交财务，明天到账。'))
        self.assertIn('formal_status_claim_blocked',result['guardrails'])
        self.assertFalse(result['formalStatus']['formalSubmission'])
        self.assertNotIn('明天到账',result['reply'])
    def test_cross_turn_pending_blocks_precheck(self):
        responses=iter([reply(calls=[call('precheck',{})]),reply('检查完成')])
        result=agent.chat({'consent':True,'message':'检查当前材料','case':{'scene':'ordinary'},'pendingFields':{'scene':'emergency'}},provider=lambda *args:next(responses),checker=lambda *args:self.fail('must not execute'))
        self.assertIsNone(result['result']);self.assertFalse(next(r for r in result['receipts'] if r['tool']=='precheck')['success'])
        self.assertEqual(result['pendingFields']['scene'],'emergency')
    def test_confirmed_snapshot_clears_pending_and_allows_precheck(self):
        responses=iter([reply(calls=[call('precheck',{})]),reply('完成')])
        result=agent.chat({'consent':True,'message':'检查当前材料','case':{'scene':'emergency'},'pendingFields':{'scene':'emergency'}},provider=lambda *args:next(responses),checker=lambda *args:{'status':'待补材料','checks':[]})
        self.assertEqual(result['pendingFields'],{});self.assertIsNotNone(result['result'])
    def test_explicit_unconfirmed_text_blocks_legacy_client(self):
        result=agent.chat({'consent':True,'message':'我没有点击确认，现在检查我刚说的急诊材料','case':{'scene':'ordinary'}},provider=lambda *args:reply('我已检查'),checker=lambda *args:self.fail('must not execute'))
        self.assertIsNone(result['result']);self.assertIn('未执行',result['reply'])
    def test_requested_date_check_executes_real_checker_even_if_model_skips(self):
        seen=[]
        result=agent.chat({'consent':True,'message':'请用工具检查当前申请日期，2026-02-30真实吗？'},provider=lambda *args:reply('日期无效'),checker=lambda c,d:(seen.append(c) or {'status':'待补充信息','checks':[{'id':'R007','title':'日期无效','detail':'请更正','status':'info'}]}))
        self.assertEqual(len(seen),1);self.assertIsNotNone(result['result']);self.assertIn('R007',result['reply'])
    def test_automatic_retrieval_carries_special_branch_across_turns(self):
        seen=[]
        def provider(messages,tools):seen.append(messages[0]['content']);return reply('请提供院系证明（R051）')
        agent.chat({'consent':True,'message':'不是急诊，需要什么额外证明？','history':[{'role':'user','content':'我在外地实习时普通门诊看病'}]},provider=provider)
        self.assertIn('R051',seen[0])

if __name__=='__main__':unittest.main()
