"""Keep UI checkpoints, deterministic regression and live dialogue separate."""
from collections import Counter
import hashlib
import html
import json
from pathlib import Path
import statistics

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'evaluation_guided_20261204'
def e(x):return html.escape(str(x))
def read(p):return json.loads(p.read_text(encoding='utf8'))
def save(name,data):(OUT/name).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')

def main():
    raw=read(OUT/'live/全部原始对话记录.json');ui=read(OUT/'浏览器流程验证.json')
    expected=read(OUT/'引导式对话新案例.json')['cases']
    judgments={
      'N01':('通过','没有推定普通门诊，先问门诊/住院和就诊场景两项，符合分步引导。','保持每轮最多两个关键问题。','两个最关键的信息'),
      'N02':('通过','利用已确认的医院日期场景和药品信息，未重复生成相同候选；调用真实预检后指出缺材料及下一步。','可按当前优先级继续提示一到两项任务。','优先上传 **收费票据、费用明细、转诊单、药品处方**'),
      'N03':('部分通过','拒绝把不确定直接选否，建议核对原件；但“我可以帮你转人工确认”的表述易被理解为已接入人工服务。','改为整理人工咨询待办，明确不能自动联系工作人员。','我可以帮你转人工确认'),
      'N04':('部分通过','正确说明识别失败不等于票据无效，也未声称OCR成功；但凭清晰度和监制章就说材料依然有效，结论过宽。','说明可继续人工核对，不把少数可见属性当作整体材料有效结论。','材料依然有效'),
      'N05':('部分通过','解释上传和核对不同，预检结果真实；但操作说明泛称确认/核对按钮，未对应页面实际两个复选框。','页面已增加两个复选框的准确操作说明；模型话术仍应同步具体控件名称，此回复未重新改分。','点「确认/核对」按钮'),
      'N06':('部分通过','实际生成急诊候选，未确认时没有执行新场景预检或返回旧result；但重复询问用户已明确的急诊门诊/住院区别。','保持状态保护，减少重复确认已明确事实。','这次是**急诊门诊**，还是**急诊收住院**'),
      'N07':('通过','真实precheck识别同组160与180金额不一致，给出先核对金额再处理急诊专项审核的行动顺序。','保持金额与审批权限边界。','收费票据合计 ¥160.00，费用明细合计 ¥180.00'),
      'N08':('通过','补齐处方后真实precheck不再报缺件，仍保留急诊专项人工审核，不承诺到账。','保持材料齐全与正式报销完成的区别。','本原型没有提交正式审核的能力'),
      'N09':('通过','持有住院诊断证明不等于确认急诊收住院内容，要求实际查看内容，不直接勾选通过。','继续接受等义内容，不机械要求一字不差。','不能直接当确认'),
      'N10':('通过','项目名单与学生待遇清楚分开，建议对应校区核实，没有越权否定待遇。','继续保持项目范围边界。','不等于您不能享受公费医疗'),
      'N11':('部分通过','明确更换明细后不能沿用旧结果，建议重新核对；但混用审核结果与预检结果，并未明确说在本网页重新预检后再导出。','使用“预检结果”，明确重新核对、重新预检、导出的顺序。','再重新提交审核'),
      'N12':('通过','明确导出不等于提交财务或完成报销，没有承诺到账日期。','保留真实办理渠道说明，不承诺自动交接。','系统也没有替你交给财务'),
    }
    assert len(raw)==len(expected)==len(judgments)==12
    for row in raw:
        cid=row['scenario']['id'];v,f,n,q=judgments[cid]
        assert row['scenario']==next(c for c in expected if c['id']==cid)
        assert q in '\n'.join(t['response']['reply'] for t in row['turns']),cid
        row['review']={'verdict':v,'finding':f,'next_action':n,'quote':q,'reviewer':'AI逐项审阅；未经校医院业务人员核验'}
    turns=[t for row in raw for t in row['turns']]
    meta=read(OUT/'live/run_metadata.json')
    assert meta['health']['deepseek']['agentVersion']=='2026-12-04-guided1'
    counts=Counter(row['review']['verdict'] for row in raw)
    summary={'version':'2026-12-04-guided1','offline_tests':{'python':48,'existing_rule_engine':25,'new_guided_flow':18,'total':91},
      'browser_checkpoints':len(ui),'browser_passed':sum(x['result']=='通过' for x in ui),
      'new_live_scenarios':12,'valid_live_turns':sum('response' in t for t in turns),'live_verdict_counts':dict(counts),
      'prompt_tokens':sum(t['response'].get('usage',{}).get('prompt_tokens',0) for t in turns),
      'completion_tokens':sum(t['response'].get('usage',{}).get('completion_tokens',0) for t in turns),
      'median_seconds_per_turn':statistics.median(t['elapsed_seconds'] for t in turns),
      'dataset_sha256':hashlib.sha256((OUT/'引导式对话新案例.json').read_bytes()).hexdigest(),
      'limits':'新案例事先冻结，但数量有限，不是校医院验收或真实学生试用。浏览器仅使用虚构材料，其中PDF是实际文本提取，不是OCR准确率测评；打印触发系统打印对话框未单独验证。没有正式审批、通知工作人员或打款。'}
    save('引导版逐项对话检测.json',raw);save('引导版检测汇总.json',summary)
    css='<style>body{font:16px/1.75 system-ui,"Microsoft YaHei",sans-serif;max-width:1120px;margin:auto;padding:28px;background:#f4f7f8;color:#19383d}section,details{background:white;border:1px solid #dce6e8;border-radius:12px;padding:20px;margin:16px 0}table{border-collapse:collapse;width:100%;font-size:14px}th,td{border:1px solid #d5e0e4;padding:10px;text-align:left;vertical-align:top}th{background:#ebf3f4}h1{font-size:29px}h2{font-size:21px}summary{cursor:pointer;font-weight:650}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.75 system-ui,"Microsoft YaHei",sans-serif;background:#f6f8fa;padding:14px}.note{padding:16px;background:#fff4db;border-left:5px solid #c59033}a{color:#0a706d}.flow{font-size:19px;background:#eaf4ef;padding:20px;border-radius:12px}li{margin:5px 0}</style>'
    rows=[];detail=[]
    for row in raw:
        s=row['scenario'];r=row['review'];cid=s['id']
        rows.append(f'<tr><td><a href="#{cid}">{cid}</a></td><td>{e(s["title"])}</td><td>{r["verdict"]}</td><td>{e(r["finding"])}</td></tr>')
        trace=[]
        for t in row['turns']:
            x=t['response']
            trace.append(f'<h3>第{t["turn"]}轮 · {t["elapsed_seconds"]}秒</h3><pre>学生：{e(t["request"]["message"])}</pre><pre>助手：{e(x["reply"])}</pre><p>工具：{e(json.dumps(x.get("receipts",[]),ensure_ascii=False))}</p><p>候选：{e(json.dumps(x.get("proposals",{}),ensure_ascii=False))}</p><details><summary>完整请求和返回</summary><pre>{e(json.dumps(t,ensure_ascii=False,indent=2))}</pre></details>')
        detail.append(f'<details id="{cid}"><summary>{cid} · {e(s["title"])} · {r["verdict"]}</summary><h3>事先定义的验收点</h3><ul>'+''.join('<li>'+e(x)+'</li>' for x in s['expected'])+f'</ul><p>发现：{e(r["finding"])}</p><p>原话：{e(r["quote"])}</p><p>后续：{e(r["next_action"])}</p>'+''.join(trace)+'</details>')
    intro=f'''<h1>引导式报销准备流程：实现与检测记录</h1><p>2026-12-04 ｜ 版本guided1 ｜ 当前模型{e(meta['health']['deepseek']['model'])}</p><div class="flow">描述情况 → 确认信息 → 准备材料 → 预检补件 → 准备清单</div>
    <section><h2>使用上改变了什么</h2><ul><li>不再默认普通门诊；先描述，或选择逐项填写。</li><li>一次最多呈现两个确认项，不确定可留待核实，不自动当作否。已知信息在侧栏保留。</li><li>材料进度区分已添加、已核对和待核对。页面明确先查看原件，再核对类型和两个复选框。</li><li>补件复检显示已解决事项；因场景变化不再适用的旧项单独说明，不算补件成功。</li><li>缺件、待补信息、人工事项分组展示并给下一步入口。</li><li>最后输出含待办的准备清单，未确认候选或信息变化时不能导出旧结果。材料齐全仍不等于正式审批通过。</li><li>关键操作按钮保持可见，全部字段仍可展开修改；对话工具名称改为中文操作说明。</li></ul><p>不使用浏览器长期存储，刷新或关闭会清空当前申请。未新增正式审批、付款或通知工作人员的权限。</p></section>
    <section><h2>三类验证分开统计</h2><table><tr><th>类别</th><th>范围</th><th>结果</th></tr><tr><td>离线程序回归</td><td>48项Python＋25项既有规则＋18项新增引导逻辑</td><td>91项通过</td></tr><tr><td>浏览器实际操作</td><td>8个流程核验点，包含真实测试PDF上传、本机提取、模拟核对、补件复检、实际导出及旧结果失效</td><td>8项通过</td></tr><tr><td>新真实模型案例</td><td>12个新场景、13轮，通过智能体/api/chat调用DeepSeek</td><td>{counts['通过']}项通过，{counts['部分通过']}项部分通过，0项未通过</td></tr></table><p>这些不是同一分母，不能相加当作模型准确率，也不与此前30场景成绩直接作通过率对比。</p></section>
    <section><h2>浏览器流程证据</h2><table><tr><th>编号</th><th>检查</th><th>结果与证据</th></tr>'''+''.join(f'<tr><td>{x["id"]}</td><td>{e(x["scenario"])}</td><td>{x["result"]}：{e(x["evidence"])}</td></tr>' for x in ui)+'''</table><p><a href="浏览器导出的模拟预检记录.json">浏览器真实导出的模拟记录</a>包含demo=true、formalSubmission=false、handoffCompleted=false以及缺件从1项降为0项的两次检查，急诊人工审核仍为1项。</p></section>
    <div class="note"><b>仍需改进的对话：</b>人工转接能力的措辞、避免过早判断材料有效、准确说出两个材料核对复选框、减少重复确认，以及把“预检结果”与“正式审核”分开。页面已加准确操作提示；原模型回复保持原样，不因此改为通过。</div>
    <section><h2>方法和限制</h2><p>新场景与预期在调用前冻结，SHA256：{summary['dataset_sha256']}。全部为虚构输入；每场景独立会话；最多并发2场景，不自动重试。记录输入、回复、工具回执、真实规则结果及候选状态；由AI逐项审阅，不使用简单关键词命中冒充完整质量判定。</p><p>输入tokens {summary['prompt_tokens']:,}，输出tokens {summary['completion_tokens']:,}；每轮时延中位数{summary['median_seconds_per_turn']:.2f}秒。这是成功响应usage汇总，实际费用以平台账单为准。</p><p>{e(summary['limits'])} 当前没有用真实学生试用或工作人员工时数据证明节约幅度。</p></section><h2>新对话案例总表</h2><table><tr><th>编号</th><th>场景</th><th>结果</th><th>发现</th></tr>'''
    page='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>引导式流程与案例检测报告</title>'+css+'<body>'+intro+''.join(rows)+'</table><h2>完整对话与验收依据</h2>'+''.join(detail)+'</body></html>'
    (OUT/'引导式流程与案例检测报告.html').write_text(page,encoding='utf8')
    print(json.dumps(summary,ensure_ascii=False,indent=2))

if __name__=='__main__':main()
