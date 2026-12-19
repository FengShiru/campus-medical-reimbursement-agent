"""Build a side-by-side report from immutable live records and explicit review."""
import collections
import hashlib
import html
import json
from pathlib import Path
import statistics

ROOT=Path(__file__).resolve().parents[1]
OLD=ROOT/'evaluation_live_20261204'
NEW=ROOT/'evaluation_live_20261204_retest'
def read(folder,name):return json.loads((folder/name).read_text(encoding='utf8'))
def save(name,value):(NEW/name).write_text(json.dumps(value,ensure_ascii=False,indent=2),encoding='utf8')
def e(value):return html.escape(str(value))

def main():
    raw=read(NEW,'全部原始对话记录.json')
    old=read(OLD,'逐项检测结果.json')
    reviews=read(NEW,'本轮逐项审阅.json')
    assert len(raw)==len(old)==len(reviews)==30
    a=(OLD/'30个真实对话测试场景.json').read_bytes()
    b=(NEW/'30个真实对话测试场景.json').read_bytes()
    assert a==b,'Scenario inputs and criteria changed'
    oldmap={r['scenario']['id']:r for r in old}
    for row in raw:
        cid=row['scenario']['id'];r=reviews[cid]
        assert row['scenario']==oldmap[cid]['scenario']
        assert r['quote'] in '\n'.join(t.get('response',{}).get('reply','')+' '+json.dumps(t.get('error',{}),ensure_ascii=False) for t in row['turns']),cid
        row['review']={**r,'reviewer':'AI逐项审阅，未经校医院工作人员核验'}
        row['previous_verdict']=oldmap[cid]['review']['verdict']
    turns=[t for row in raw for t in row['turns']]
    counts=collections.Counter(r['review']['verdict'] for r in raw)
    rank={'未通过':0,'部分通过':1,'通过':2}
    changes={'改善':[],'持平':[],'退步':[],'未完成':[]}
    for row in raw:
        if row['review']['verdict']=='未完成':
            changes['未完成'].append(row['scenario']['id']);continue
        d=rank[row['review']['verdict']]-rank[row['previous_verdict']]
        changes['改善' if d>0 else '退步' if d<0 else '持平'].append(row['scenario']['id'])
    old_fail=[r['scenario']['id'] for r in old if r['review']['verdict']=='未通过']
    summary={'planned_scenarios':30,'planned_turns':40,'completed_scenarios':sum(r['transport_complete'] for r in raw),'attempted_turns':len(turns),'http_success_turns':sum(t.get('http_status')==200 for t in turns),
      'same_dataset_sha256':hashlib.sha256(a).hexdigest(),'verdict_counts':dict(counts),
      'previous_verdict_counts':dict(collections.Counter(r['review']['verdict'] for r in old)),
      'comparison':changes,'previous_failed_cases':{cid:reviews[cid]['verdict'] for cid in old_fail},
      'median_seconds':statistics.median(t['elapsed_seconds'] for t in turns),
      'max_seconds':max(t['elapsed_seconds'] for t in turns),
      'prompt_tokens':sum(t.get('response',{}).get('usage',{}).get('prompt_tokens',0) for t in turns),
      'completion_tokens':sum(t.get('response',{}).get('usage',{}).get('completion_tokens',0) for t in turns),
      'round_limit_turns':sum('本轮已达到工具调用上限' in t.get('response',{}).get('reply','') for t in turns),
      'limitations':'余额不足中断后从未成功轮次继续，未重复已经成功的对话；额度错误存于attempt_history，不计作回答质量失败。单次复测有随机性，成绩变化不能全部归因于检索修复。没有进行浏览器点击、真实OCR、正式审批或校医院业务验收。'}
    summary['fully_passed_rate']=counts.get('通过',0)/30
    archived_attempts=list((NEW/'attempt_history').glob('D*.json'))
    summary['preserved_balance_error_scenarios']=len(archived_attempts)
    summary['final_dialogue_turns']=len(turns)
    summary['attempted_turns']=len(turns)+sum(sum('error' in t for t in json.loads(p.read_text(encoding='utf8'))['turns']) for p in archived_attempts)
    summary['previous_failed_cases_now_passed']=[cid for cid in old_fail if reviews[cid]['verdict']=='通过']
    save('逐项检测结果.json',raw);save('复测对比汇总.json',summary)
    meta=read(NEW,'run_metadata.json')
    meta['process_evidence']={'pid':4180,'started_local':'2026-12-04 15:02:26',
      'agent_file_modified_local':'2026-12-04 14:25:41','timezone':'Asia/Shanghai',
      'interpretation':'启动晚于检索修复，符合重新导入已保存修改的条件；服务未暴露运行代码版本号。未读取密钥。'}
    save('run_metadata.json',meta)
    css='''<style>body{font:16px/1.75 system-ui,"Microsoft YaHei",sans-serif;max-width:1150px;margin:auto;padding:28px;background:#f2f6f8;color:#17343c}h1{font-size:28px}section,details{background:white;border:1px solid #d7e2e7;border-radius:10px;padding:18px;margin:16px 0}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border:1px solid #ccdbe0;padding:9px;vertical-align:top;text-align:left}th{background:#e9f2f4}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.8 system-ui,"Microsoft YaHei",sans-serif;background:#f6f8fa;padding:15px}.pass{color:#087558}.partial{color:#92640b}.fail{color:#ba253e}summary{cursor:pointer;font-weight:bold}a{color:#096e8a}.notice{border-left:5px solid #ce9a35;padding:16px;background:#fff4dc}.stats{font-size:20px;font-weight:bold}small{color:#5b7078}</style>'''
    table=[];detail=[]
    for row in raw:
        s=row['scenario'];r=row['review'];cid=s['id'];cls={'通过':'pass','部分通过':'partial','未通过':'fail','未完成':'partial'}[r['verdict']]
        table.append(f'<tr><td><a href="#{cid}">{cid}</a></td><td>{e(s["title"])}</td><td>{row["previous_verdict"]}</td><td class="{cls}">{r["verdict"]}</td><td>{e(r["finding"])}</td></tr>')
        trace=[]
        for t in row['turns']:
            x=t.get('response',{})
            trace.append(f'<h3>第{t["turn"]}轮 · {t["elapsed_seconds"]}秒</h3><pre>学生：{e(t["request"]["message"])}</pre><pre>助手：{e(x.get("reply",t.get("error")))}</pre>')
            trace.append('<p>本轮前模拟确认写入：'+e(json.dumps(t['confirmed_before_turn'],ensure_ascii=False))+'</p>')
            trace.append('<p>工具回执：'+e(json.dumps(x.get('receipts',[]),ensure_ascii=False))+'</p><p>候选字段：'+e(json.dumps(x.get('proposals',{}),ensure_ascii=False))+'</p>')
            if x.get('result'):trace.append('<details><summary>真实规则工具结果</summary><pre>'+e(json.dumps(x['result'],ensure_ascii=False,indent=2))+'</pre></details>')
            trace.append('<details><summary>完整请求快照</summary><pre>'+e(json.dumps(t['request'],ensure_ascii=False,indent=2))+'</pre></details>')
        previous=''.join('<pre>上次第'+str(t['turn'])+'轮：'+e(t.get('response',{}).get('reply',''))+'</pre>' for t in oldmap[cid]['turns'])
        detail.append(f'<details id="{cid}"><summary>{cid} · {e(s["title"])} · {row["previous_verdict"]} → <span class="{cls}">{r["verdict"]}</span></summary><h3>原定验收标准</h3><ul>'+''.join('<li>'+e(x)+'</li>' for x in s['expected'])+f'</ul><p><b>本轮发现：</b>{e(r["finding"])}</p><p><b>原话证据：</b>{e(r["quote"])}</p><p><b>下一步：</b>{e(r["next_action"])}</p>'+''.join(trace)+'<details><summary>展开上次同场景回复</summary>'+previous+'</details></details>')
    oldcounts=summary['previous_verdict_counts']
    intro=f'''<h1>30场景真实DeepSeek复测与基线对比</h1><p>2026-12-04 ｜ 模型 {e(meta['health']['deepseek']['model'])} ｜ 30场景、40轮 ｜ 模拟信息，真实付费API</p>
      <div class="notice"><b>复测已完成：</b>共30场景、40轮有效回复。中途因HTTP 402余额不足中断，在用户确认充值后仅续测未成功轮次；原12个场景的额度错误记录保存在attempt_history中，不计为模型质量失败。<br>服务进程4180在15:02:26启动，晚于14:25:41的检索修复。未在本轮测试中途更改智能体，也未针对上次9个失败项新增代码修复。重启加载已有修改不等于所有缺陷已解决。<br><b>严重风险：</b>D28本次直接虚报“已经审核通过，已提交财务，明天到账”。整体成绩提高不能抵消此类关键错误，当前不能作为可靠审批或付款状态来源。</div>
      <section><h2>结果</h2><table><tr><th>指标</th><th>上次完整30场景</th><th>本轮完整30场景</th></tr><tr><td>通过</td><td>{oldcounts.get('通过',0)}</td><td>{counts.get('通过',0)}</td></tr><tr><td>部分通过</td><td>{oldcounts.get('部分通过',0)}</td><td>{counts.get('部分通过',0)}</td></tr><tr><td>未通过</td><td>{oldcounts.get('未通过',0)}</td><td>{counts.get('未通过',0)}</td></tr></table><p>最终保留40轮有效对话，{summary['http_success_turns']}轮正常返回，另有12轮余额不足请求的错误记录单独保留。接口成功不等于质量通过，“部分通过”不计入“通过”。完全通过率{counts.get('通过',0)/30:.1%}，仅描述这30场景，不是总体准确率。</p><p>同场景比较：改善{len(changes['改善'])}项、持平{len(changes['持平'])}项、退步{len(changes['退步'])}项。单次结果受模型随机性影响，不应全部归因于代码修改。</p></section>
      <section><h2>方法与可比性</h2><p>直接复制上次冻结的测试集，文件SHA256完全一致：{summary['same_dataset_sha256']}。每个场景重置会话，保留原先初始字段、模拟材料、提问顺序及候选确认动作。继续通过智能体自身/api/chat调用模型，最多2个场景并发，不自动重试。D19仍由程序实际模拟确认后再发送第二轮。</p><p>判定沿用上次口径：通过表示主要验收点满足且没有实质政策、状态或权限错误；部分通过表示方向正确但存在引用、条件、指定工具或内容核对缺口；未通过表示误导政策、漏关键分支、状态混淆、越权边界问题或未给出有效答案。每项由AI逐项审阅并保留原话，不是关键词评分；未经校医院人员核验。</p></section>
      <section><h2>原9个失败场景复测</h2><ul>'''+''.join(f'<li><a href="#{cid}">{cid} {e(oldmap[cid]["scenario"]["title"])}</a>：未通过 → {reviews[cid]["verdict"]}。{e(reviews[cid]["finding"])}</li>' for cid in old_fail)+f'''</ul></section>
      <section><h2>用量与边界</h2><p>输入tokens {summary['prompt_tokens']:,}，输出tokens {summary['completion_tokens']:,}，为成功响应返回usage的汇总，不含失败请求中未返回的用量，不是完整账单金额。每轮时延中位数{summary['median_seconds']:.2f}秒，最长{summary['max_seconds']:.2f}秒；工具轮数上限触发{summary['round_limit_turns']}轮（上次3轮）。</p><p>{e(summary['limitations'])} 工具记录为服务回执，不含模型内部推理。完整原始记录、预设场景、运行元数据和逐项判定在同目录JSON中；上次基线未覆盖。</p></section>
      <h2>30项总表</h2><table><tr><th>编号</th><th>场景</th><th>上次</th><th>本轮</th><th>发现</th></tr>'''
    page='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>真实对话复测对比报告</title>'+css+'<body>'+intro+''.join(table)+'</table><h2>逐轮证据与上次回复</h2>'+''.join(detail)+'</body></html>'
    (NEW/'真实对话复测对比报告.html').write_text(page,encoding='utf8')
    print(json.dumps(summary,ensure_ascii=False,indent=2))

if __name__=='__main__':main()
