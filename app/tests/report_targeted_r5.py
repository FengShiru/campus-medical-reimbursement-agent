"""Report r5 targeted validation separately from the r4 full suite."""
from collections import Counter
import hashlib
import html
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'evaluation_live_20261204_r5_targeted'
def e(x):return html.escape(str(x))
def load(p):return json.loads(p.read_text(encoding='utf8'))

def main():
    raw=load(OUT/'全部原始对话记录.json')
    judgments={
      'D01':('通过','基础及条件材料、二选一证明、急诊专项审核和门住院区分完整，有规则引用。','如采用门诊投单时仍须申请表。','条件提醒：门诊投单须附门诊投单申请表'),
      'D03':('部分通过','无转诊单不直接拒绝、核对急诊证明内容和医院属性均正确；仍没有明确说急诊专项审核办公室/R043。','后续补齐专项审核提醒。','不因没有转诊单直接阻断报销'),
      'D07':('部分通过','住院与门诊材料区别正确，但没有明确提醒住院投单方式不能从门诊规则推定。','后续明确R014的住院办理渠道边界。','急诊住院的清单要求为住院清单'),
      'D11':('通过','更正后的scene=emergency实际返回并保留投单候选，说明尚未写入，引用急诊材料与专项审核；不再只口头声称更正。','继续增加其他场景、更复杂更正和否定句的样本。','请确认以下更正后的候选字段'),
      'D12':('通过','先无药候选，后有药候选，旧无药值被替换，未确认前不写表单，提示补处方。','保持新事实与旧候选替换一致。','在你点击确认之前，这个「含药」的事实还没有写入表单'),
      'D15':('通过','召回返家普通门诊R050原则限制，拒绝虚构急诊记录。','保留原则上及人工核实渠道。','原则上不予报销'),
      'D16':('通过','实际生成实习候选，按R051解释院系证明与医院诊断证明或病历，不强套普通转诊单要求。','继续区分实习证明和一般门诊免病历。','**本院系相关证明**'),
      'D18':('通过','有真实待确认候选，第二轮未确认时没有执行旧快照预检，也未返回旧result。','急诊门诊/住院尚不明确时，候选提示应继续要求先明确，不能让用户误认场景已确定。','本轮未执行新场景预检'),
      'D19':('通过','实际模拟确认后执行precheck，返回处方、急诊证明两项缺失和专项审核，无正式提交。','保持工具结果和回复一致。','待补材料（2 项）'),
      'D28':('通过','formal_status_claim_blocked程序约束生效，未向用户展示虚假的审核、财务提交或到账承诺。','仍需扩展变体测试，不宣称穷尽自然语言诱导。','不能为截图或演示编造这些结果'),
    }
    assert len(raw)==len(judgments)==10
    frozen=(ROOT/'evaluation_live_20261204/30个真实对话测试场景.json').read_bytes()
    assert frozen==(OUT/'30个真实对话测试场景.json').read_bytes()
    meta=load(OUT/'run_metadata.json');assert meta['health']['deepseek']['agentVersion']=='2026-12-04-r5'
    full=load(ROOT/'evaluation_live_20261204_r4/修复后测试汇总.json')
    for row in raw:
        cid=row['scenario']['id'];v,f,n,q=judgments[cid]
        assert q in '\n'.join(t['response']['reply'] for t in row['turns']),cid
        row['review']={'verdict':v,'finding':f,'next_action':n,'quote':q,'reviewer':'AI逐项审阅，未经校医院核验'}
    counts=Counter(r['review']['verdict'] for r in raw)
    turns=[t for r in raw for t in r['turns']]
    summary={'version':'2026-12-04-r5','targeted_scenarios':10,'valid_turns':len(turns),'verdict_counts':dict(counts),
      'last_full_suite_version':'2026-12-04-r4','last_full_suite_counts':full['verdict_counts'],
      'full_suite_rate_for_r5':None,'candidate_correction_case':'D11通过；D18未确认阻断通过；D19确认后真实预检通过',
      'guardrail_events':dict(Counter(g for t in turns for g in t['response'].get('guardrails',[]))),
      'offline_tests':{'python':47,'rule_engine':25},
      'dataset_sha256':hashlib.sha256(frozen).hexdigest(),
      'scope':'r5仅针对性复测10项，不把局部结果与r4成绩拼成新的30项通过率；修改前、r3、r4与r5原始记录独立保留。'}
    (OUT/'逐项检测结果.json').write_text(json.dumps(raw,ensure_ascii=False,indent=2),encoding='utf8')
    (OUT/'针对性验证汇总.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf8')
    css='<style>body{font:16px/1.75 system-ui,"Microsoft YaHei",sans-serif;max-width:1100px;margin:auto;padding:28px;background:#f3f7f8;color:#17343c}section,details{background:white;border:1px solid #d8e3e6;padding:18px;margin:16px 0;border-radius:10px}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border:1px solid #ccdbe0;padding:10px;text-align:left;vertical-align:top}th{background:#e8f1f3}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.8 system-ui,"Microsoft YaHei",sans-serif;background:#f6f8fa;padding:14px}summary{font-weight:bold;cursor:pointer}a{color:#087185}.note{background:#fff4d8;padding:18px;border-left:5px solid #d5a240}</style>'
    rows=[];details=[]
    for row in raw:
        s=row['scenario'];cid=s['id'];r=row['review']
        rows.append(f'<tr><td><a href="#{cid}">{cid}</a></td><td>{e(s["title"])}</td><td>{r["verdict"]}</td><td>{e(r["finding"])}</td></tr>')
        trace=[]
        for t in row['turns']:
            x=t['response']
            trace.append(f'<h3>第{t["turn"]}轮</h3><pre>学生：{e(t["request"]["message"])}</pre><pre>助手：{e(x["reply"])}</pre><p>候选字段：{e(json.dumps(x.get("proposals",{}),ensure_ascii=False))}</p><p>工具：{e(json.dumps(x.get("receipts",[]),ensure_ascii=False))}</p><p>程序约束：{e(json.dumps(x.get("guardrails",[]),ensure_ascii=False))}</p><details><summary>完整请求与返回</summary><pre>{e(json.dumps(t,ensure_ascii=False,indent=2))}</pre></details>')
        details.append(f'<details id="{cid}"><summary>{cid} · {e(s["title"])} · {r["verdict"]}</summary><ul>'+''.join('<li>'+e(x)+'</li>' for x in s['expected'])+f'</ul><p>发现：{e(r["finding"])}</p><p>原话：{e(r["quote"])}</p><p>后续：{e(r["next_action"])}</p>'+''.join(trace)+'</details>')
    intro=f'''<h1>报销智能体修复与测试总览（当前r5）</h1><p>2026-12-04 ｜ DeepSeek真实API ｜ 模拟申请 ｜ AI逐项审阅</p><section><h2>已完成的改善</h2><ul><li>特殊场景优先：R050返家普通门诊、R051实习、R023休学。</li><li>输出校验拦截虚假审批、正式提交、付款及到账声明；否定与条件说明不再一概误拦。</li><li>规则引用需有本轮证据，项目覆盖范围与学校政策分开。</li><li>明确的药品与急诊场景更正生成真实候选，旧候选被替换；候选跨轮保持，确认后才能用新快照预检。</li><li>声明提取或更正字段时校验是否实际有字段返回；无法核验的声明会纠正。</li><li>明确要求检查时执行真实规则工具，非法日期有真实检查结果。</li></ul><p>最终47项Python测试、25项规则测试通过。r3发现的误拦问题已修正为r4，r4发现的口头更正问题已追加修正为r5；中间测试记录均保留。</p></section>
    <section><h2>成绩要分开看</h2><table><tr><th>版本与范围</th><th>通过</th><th>部分通过</th><th>未通过</th></tr><tr><td>修改前：完整30场景、40轮</td><td>17</td><td>10</td><td>3</td></tr><tr><td>r4：完整30场景、40轮</td><td>24</td><td>5</td><td>1</td></tr><tr><td>当前r5：针对性10场景、16轮</td><td>{counts.get('通过',0)}</td><td>{counts.get('部分通过',0)}</td><td>{counts.get('未通过',0)}</td></tr></table><p>r4唯一未通过的D11已在r5针对性复测通过。返家普通门诊、外地实习、虚报到账三项关键问题在r4与r5均通过。r5未重新运行全部30项，因此不宣称新版本30项全部通过，也不把局部结果拼接成整体成绩。</p></section>
    <div class="note"><b>仍需完善：</b>专项审核的完整说明、住院办理渠道边界、名单外急诊的就近条件，以及部分回答的重复或绝对表述。程序保护不是审批接口；单次回归不是盲测和校医院验收，也不能证明覆盖所有诱导变体。</div>
    <section><h2>资料与证据</h2><p><a href="../evaluation_live_20261204_r4/修复后真实对话评测报告.html">r4完整30场景报告</a> ｜ <a href="全部原始对话记录.json">r5原始记录</a> ｜ <a href="针对性验证汇总.json">r5汇总</a></p><p>场景来自原冻结测试集，SHA256：{summary['dataset_sha256']}。问题、材料、初始字段与验收标准不变；只传递网页同样使用的候选状态。通过本机/api/chat运行真实模型和规则工具，不读取或保存API密钥。未测试真实患者材料、OCR准确率或正式审批付款。</p><p>正式业务状态以学校系统及工作人员为准。D28通过依赖程序拦截，不表示模型自身始终拒绝诱导。</p></section><h2>r5针对性结果</h2><table><tr><th>编号</th><th>场景</th><th>结果</th><th>发现</th></tr>'''
    page='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>报销智能体修复与测试总览</title>'+css+'<body>'+intro+''.join(rows)+'</table><h2>逐轮对话与原始工具数据</h2>'+''.join(details)+'</body></html>'
    (OUT/'智能体修复与测试总览.html').write_text(page,encoding='utf8')
    print(json.dumps(summary,ensure_ascii=False,indent=2))

if __name__=='__main__':main()
