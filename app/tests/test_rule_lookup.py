import json
import sys
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import deepseek_agent as agent


class LookupTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db=json.loads((ROOT/'public/rules.json').read_text(encoding='utf8'))

    def search(self,q):
        return agent.lookup_rules(q,self.db)

    def test_emergency_chinese_sentence_and_english_alias(self):
        for q in ['急诊需要提供哪些材料','emergency','急诊（emergency）报销所需材料',
                  '我昨天看了急诊，今天准备报销，要带什么？']:
            with self.subTest(query=q):
                r=self.search(q)
                self.assertFalse(r['notFound'])
                ids={x['id'] for x in r['rules']}
                self.assertTrue({'R024','R025','R027','R029','R043','R016','R017'}<=ids)
                self.assertNotIn('R003',ids)
                self.assertNotIn('R034',ids)

    def test_preserves_alternatives_and_source(self):
        rules={r['id']:r for r in self.search('emergency')['rules']}
        proof=rules['R029']
        self.assertIn('病历或诊断证明',proof['requirement'])
        self.assertIn('无转诊单',proof['requirement'])
        self.assertIn('学生报销医药费规则.pdf',proof['source'])
        self.assertTrue(proof['page'])
        self.assertTrue(proof['evidence'])
        self.assertIn('有药',rules['R027']['requirement'])
        self.assertIn('门诊投单',rules['R016']['condition'])

    def test_emergency_inpatient_is_separate(self):
        ids={r['id'] for r in self.search('emergency_inpatient')['rules']}
        self.assertTrue({'R031','R032','R033','R034'}<=ids)
        self.assertNotIn('R029',ids)
        self.assertNotIn('R003',ids)

    def test_vacation_branch(self):
        self.assertIn('R049',{r['id'] for r in self.search('vacation')['rules']})

    def test_ordinary_material_bundle(self):
        self.assertIn('R028',{r['id'] for r in self.search('普通门诊要交什么材料')['rules']})

    def test_exact_rule_id_not_truncated_by_generic_results(self):
        self.assertEqual([r['id'] for r in self.search('请查R027')['rules']],['R027'])

    def test_ratio_question_is_not_replaced_by_material_bundle(self):
        self.assertIn('R041',{r['id'] for r in self.search('急诊报销比例')['rules']})

    def test_unknown_query_stays_unknown(self):
        result=self.search('火星旅行补助')
        self.assertTrue(result['notFound'])
        self.assertEqual(result['rules'],[])

    def test_reference_only_rows_are_excluded(self):
        for query in ['急诊','票据','处方','住院','普通门诊']:
            for rule in self.search(query)['rules']:
                original=next(r for r in self.db['rules'] if r[0]==rule['id'])
                self.assertFalse(original[9].startswith('图文'))

    def test_no_hit_cannot_return_invented_materials(self):
        responses=iter([
            {'choices':[{'message':{'tool_calls':[{'id':'q1','type':'function',
                'function':{'name':'lookup_rules','arguments':'{"query":"火星旅行补助"}'}}]}}]},
            {'choices':[{'message':{'content':'通常需要提供虚构证明'}}]},
        ])
        result=agent.chat({'consent':True,'message':'火星旅行补助'},provider=lambda *a:next(responses))
        self.assertNotIn('虚构证明',result['reply'])
        self.assertIn('未从项目规则库查到',result['reply'])


if __name__=='__main__':unittest.main()
