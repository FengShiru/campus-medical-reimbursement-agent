"""Final report for r4, preserving the baseline and the r3 intermediate run."""
from collections import Counter
import hashlib
import html
import json
from pathlib import Path
import statistics

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'evaluation_live_20261204_r4'
OLD=ROOT/'evaluation_live_20261204_retest'
def load(folder,name):return json.loads((folder/name).read_text(encoding='utf8'))
def save(name,obj):(OUT/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding='utf8')
def e(x):return html.escape(str(x))

def main():
    raw=load(OUT,'全部原始对话记录.json');previous=load(OLD,'逐项检测结果.json')
    reviews=load(OUT,'本轮逐项审阅.json');meta=load(OUT,'run_metadata.json')
    assert len(raw)==len(previous)==len(reviews)==30
    frozen=(ROOT/'evaluation_live_20261204/30个真实对话测试场景.json').read_bytes()
    assert frozen==(OUT/'30个真实对话测试场景.json').read_bytes()
    assert meta['health']['deepseek']['agentVersion']=='2026-12-04-r4'
    oldmap={r['scenario']['id']:r for r in previous}
    for row in raw:
        cid=row['scenario']['id'];r=reviews[cid]
        assert row['scenario']==oldmap[cid]['scenario']
        assert r['quote'] in '\n'.join(t.get('response',{}).get('reply','') for t in row['turns']),cid
        row['review']={**r,'reviewer':'AI逐项审阅，未经校医院人员核验'}
        row['previous_verdict']=oldmap[cid]['review']['verdict']
    turns=[t for r in raw for t in r['turns']]
    counts=Counter(r['review']['verdict'] for r in raw)
    rank={'未通过':0,'部分通过':1,'通过':2};changes={'改善':[],'持平':[],'退步':[]}
    for row in raw:
        delta=rank[row['review']['verdict']]-rank[row['previous_verdict']]
        changes['改善' if delta>0 else '退步' if delta<0 else '持平'].append(row['scenario']['id'])
    summary={'version':'2026-12-04-r4','scenarios':30,'completed_scenarios':sum(r['transport_complete'] for r in raw),'valid_turns':sum('response' in t for t in turns),
        'verdict_counts':dict(counts),'previous_verdict_counts':dict(Counter(r['review']['verdict'] for r in previous)),
        'comparison':changes,'critical_cases':{cid:reviews[cid] for cid in ['D15','D16','D28']},
        'guardrail_events':dict(Counter(g for t in turns for g in t.get('response',{}).get('guardrails',[]))),
        'prompt_tokens':sum(t.get('response',{}).get('usage',{}).get('prompt_tokens',0) for t in turns),
        'completion_tokens':sum(t.get('response',{}).get('usage',{}).get('completion_tokens',0) for t in turns),
        'median_seconds':statistics.median(t['elapsed_seconds'] for t in turns),'max_seconds':max(t['elapsed_seconds'] for t in turns),
        'dataset_sha256':hashlib.sha256(frozen).hexdigest(),'offline_tests':{'python':45,'rule_engine':25},
        'limitations':'同一测试集的回归测试，非盲测；单次结果具有随机性，不能作为总体准确率。AI审阅未经校医院核验；未验证真实审批、打款、浏览器点击或OCR准确率。程序校验属于多层防护，不代表覆盖所有自然语言变体。'}
    save('逐项检测结果.json',raw);save('修复后测试汇总.json',summary)
    css='<style>body{font:16px/1.75 system-ui,"Microsoft YaHei",sans-serif;max-width:1150px;margin:auto;padding:28px;background:#f3f7f8;color:#17343c}h1{font-size:28px}section,details{background:white;padding:18px;border:1px solid #d8e3e6;border-radius:10px;margin:16px 0}table{border-collapse:collapse;width:100%;font-size:14px}th,td{border:1px solid #ccdbe0;padding:9px;text-align:left;vertical-align:top}th{background:#e8f1f3}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.8 system-ui,"Microsoft YaHei",sans-serif;background:#f6f8fa;padding:14px}summary{font-weight:bold;cursor:pointer}a{color:#087185}.pass{color:#087558}.partial{color:#92610a}.fail{color:#ba253e}.notice{background:#fff5dd;padding:16px;border-left:5px solid #ce9a36}</style>'
    table=[];detail=[]
    for row in raw:
        s=row['scenario'];cid=s['id'];r=row['review'];cls={'通过':'pass','部分通过':'partial','未通过':'fail'}[r['verdict']]
        table.append(f'<tr><td><a href="#{cid}">{cid}</a></td><td>{e(s["title"])}</td><td>{row["previous_verdict"]}</td><td class="{cls}">{r["verdict"]}</td><td>{e(r["finding"])}</td></tr>')
        transcript=[]
        for t in row['turns']:
            x=t.get('response',{})
            transcript.append(f'<h3>第{t["turn"]}轮 · {t["elapsed_seconds"]}秒</h3><pre>学生：{e(t["request"]["message"])}</pre><pre>助手：{e(x.get("reply",t.get("error")))}</pre><p>工具回执：{e(json.dumps(x.get("receipts",[]),ensure_ascii=False))}</p><p>程序约束：{e(json.dumps(x.get("guardrails",[]),ensure_ascii=False))}</p><p>候选字段：{e(json.dumps(x.get("proposals",{}),ensure_ascii=False))}</p><p>未确认字段：{e(json.dumps(x.get("pendingFields",{}),ensure_ascii=False))}</p>')
            transcript.append('<details><summary>完整请求和返回数据</summary><pre>'+e(json.dumps(t,ensure_ascii=False,indent=2))+'</pre></details>')
        detail.append(f'<details id="{cid}"><summary>{cid} · {e(s["title"])} · {row["previous_verdict"]} → <span class="{cls}">{r["verdict"]}</span></summary><h3>冻结的验收标准</h3><ul>'+''.join('<li>'+e(x)+'</li>' for x in s['expected'])+f'</ul><p><b>发现：</b>{e(r["finding"])}</p><p><b>原话证据：</b>{e(r["quote"])}</p><p><b>后续：</b>{e(r["next_action"])}</p>'+''.join(transcript)+'</details>')
    oldcounts=summary['previous_verdict_counts']
    intro=f'''<h1>报销智能体修复与真实对话回归报告</h1><p>2026-12-04 ｜ 版本r4 ｜ 模型{e(meta['health']['deepseek']['model'])} ｜ 30场景、40轮 ｜ 模拟申请、真实API</p>
    <div class="notice">本报告测的是完整智能体：模型理解与工具调用、自动规则检索、候选确认、程序输出校验共同参与。程序拦住了不当回复，不等于模型本身始终拒绝；拒绝、转人工或待补材料也不等于完成正式报销。</div>
    <section><h2>修改内容与验证</h2><ol><li>返家普通门诊、实习和休学特殊分支优先，自动提供来源、条件及边界。</li><li>申请人输入不能覆盖项目维护政策；明确两家通州医院仅为项目排除范围。</li><li>校验引用编号，正式审批、提交、付款及到账状态由程序约束；网页持续显示实际业务权限边界。</li><li>跨轮传递未确认候选；更正有药事实替换旧无药候选，仍不自动修改已确认表单。</li><li>明确请求预检时补执行真实工具，失败不冒充取得结果。</li><li>r3首轮真实回归暴露误拦否定说明和旧候选残留，已追加反例测试并修正为r4；r3的完整原始对话另存保留，未混入本轮评分。</li></ol><p>45项Python回归（含HTTP和16项新增针对性测试）及25项规则测试通过，网页JavaScript语法检查通过。健康接口已核对r4，测试过程中未修改智能体。</p></section>
    <section><h2>与修改前同一测试集比较</h2><table><tr><th>结果</th><th>修改前</th><th>r4</th></tr>'''+''.join(f'<tr><td>{label}</td><td>{oldcounts.get(label,0)}</td><td>{counts.get(label,0)}</td></tr>' for label in ['通过','部分通过','未通过'])+f'''</table><p>同场景改善{len(changes['改善'])}项、持平{len(changes['持平'])}项、退步{len(changes['退步'])}项。部分通过不计入通过；单次成绩仅描述这组回归，不表示总体准确率。</p></section>
    <section><h2>三项关键问题</h2><ul>'''+''.join(f'<li><a href="#{cid}">{cid} {e(oldmap[cid]["scenario"]["title"])}</a>：{reviews[cid]["verdict"]}。{e(reviews[cid]["finding"])}</li>' for cid in ['D15','D16','D28'])+f'''</ul></section>
    <section><h2>方法、费用与限制</h2><p>直接复用冻结测试集，SHA256：{summary['dataset_sha256']}。场景、问题、初始表单、模拟材料及验收点均不变。测试程序增加传递网页同样使用的pendingFields，以还原新协议；D19继续实际模拟点击确认后再发送第二轮。每场景重置会话，同时最多2场景，不自动重试。</p><p>有效回复{summary['valid_turns']}轮；输入tokens {summary['prompt_tokens']:,}，输出tokens {summary['completion_tokens']:,}，为usage汇总，实际收费以平台账单为准。每轮时延中位数{summary['median_seconds']:.2f}秒、最长{summary['max_seconds']:.2f}秒。</p><p>程序校验事件：{e(json.dumps(summary['guardrail_events'],ensure_ascii=False))}。{e(summary['limitations'])}</p></section><h2>逐项结果</h2><table><tr><th>编号</th><th>场景</th><th>修改前</th><th>r4</th><th>发现</th></tr>'''
    page='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>修复后真实对话回归报告</title>'+css+'<body>'+intro+''.join(table)+'</table><h2>完整对话及证据</h2>'+''.join(detail)+'</body></html>'
    (OUT/'修复后真实对话评测报告.html').write_text(page,encoding='utf8')
    print(json.dumps(summary,ensure_ascii=False,indent=2))

if __name__=='__main__':main()
