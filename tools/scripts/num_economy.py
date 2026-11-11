#!/usr/bin/env python3
"""K26f：按实际交易口径核经济上下界；不把条件产能当玩家收入。"""
import itertools
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CFG = 'pack/kubejs/config/'
OUT = ROOT / 'tools/reports/numbers/economy.json'
KNOWN = Path(__file__).with_name('num_economy_known.json')


def load(path):
    return json.loads((ROOT / path).read_text())


def main():
    cfg = load(CFG + 'liandong_economy.json')
    level = load(CFG + 'liandong_level.json')
    skills = load(CFG + 'liandong_skills.json')
    quench = load(CFG + 'liandong_quench.json')
    stages = load('tools/reports/numbers/progression.json')['阶段']
    output = load('tools/reports/numbers/output.json')
    numbers = load('tools/reports/costaudit/numbers.json')
    issues = []
    def issue(key, why):
        issues.append({'键': key, '问题': why})
    def stage(item):
        return stages.get(item, {}).get('阶')
    buys = []
    for group, goods in [('system.buy', cfg['system']['buy']), ('goods', cfg['goods'])] + [
            ('island.' + k + '.goods', v['goods']) for k, v in cfg['island'].items()]:
        for key, g in goods.items():
            buys.append(dict(g, 键=group + '.' + key, 阶段=stage(g['item']),
                             出处=CFG + 'liandong_economy.json:' + group + '.' + key))
    for g in buys:
        if g['cost'] <= 0 or g['count'] <= 0:
            issue('非法商品:' + g['键'], '数量和价格必须为正')
    # 全服共享市场；以所有品种都特价作为包络，不当可同时实现的收入。
    market = []
    for key, g in cfg['system']['sell'].items():
        a = g['pay'] * max(1, cfg['system']['featured_mult']) * cfg['system']['market_k']
        k = cfg['system']['market_k']
        if min(a, k, g['count']) <= 0:
            issue('非法收购:' + key, '正价格、批量和衰减参数是有限回收的前提')
            continue
        # JS Math.round(x) 对正数为 floor(x+.5)，临界 .5 仍成交。
        batches = max(0, math.floor(2 * a - k) + 1)
        prices = [math.floor(a / (k + s) + .5) for s in range(batches)]
        market.append(dict(g, 键=key, 阶段=stage(g['item']), 空仓到拒收批数=batches,
                           空仓收入上界=sum(prices), 首批最高价=prices[0] if prices else 0,
                           出处=[CFG + 'liandong_economy.json:system.sell.' + key,
                               'pack/kubejs/server_scripts/20_economy.js:price/marketView/syssell']))
    machines = []
    for g in market:
        sources = [s for s in output['产出源'] if s['物品'] == g['item']]
        for s in sources:
            h = s.get('每小时上界')
            # K26d 已将转换边挂上计时供料；此处沿用，不把每次倍率当每秒速率。
            if h is None or not math.isfinite(h) or h < 0:
                issue('机器缺速率:' + g['键'], 'K26d源缺有限非负计时上界')
                continue
            batches = min(g['空仓到拒收批数'], math.floor(h / g['count']))
            a = g['pay'] * max(1, cfg['system']['featured_mult']) * cfg['system']['market_k']
            income = sum(math.floor(a / (cfg['system']['market_k'] + n) + .5) for n in range(batches))
            machines.append({'卖出键': g['键'], '物品': g['item'], '源': s['源'],
                             '阶段': stage(s.get('阶段源', g['item'])), '件/h上界': h,
                             '空仓首小时铜上界': income, '持续小时铜下界': 0,
                             '计量角色': s.get('计量角色', '计时源'),
                             '前提': s.get('前提'), '推导': s.get('推导'), '出处': s['出处']})
        if sources:
            issue('机器触顶:' + g['键'], '自动产物可卖；有限全服市场会触顶，跨日减半可恢复部分收购；不是无等待无限钱。实际产量、成本和多人竞争未验证。')
    tables = []
    for st, (name, lv) in enumerate(zip(level['stage_names'], level['stages'])):
        orders = [(key, o) for key, o in cfg['orders'].items()
                  if o.get('min_level', 0) <= lv and stage(o['item']) is not None and stage(o['item']) <= st]
        # 每张最多交一次，日轮换可能只给其中一组，因此这是跨候选组合上界。
        sums = [sum(o['pay'] for _, o in combo)
                for n in range(min(cfg['daily_orders'], len(orders)) + 1)
                for combo in itertools.combinations(orders, n)
                if sum(o['pay'] for _, o in combo) <= cfg['daily_copper']]
        cap = max(sums, default=0)
        available = [g for g in buys if g['阶段'] is not None and g['阶段'] <= st]
        fees = [dict(级=i + 1, 铜每次=q['fee'], 材料=q['material'], 成功率=q['chance'])
                for i, q in enumerate(quench['steps']) if stage(q['material']) is not None and stage(q['material']) <= st]
        tables.append({'阶段': st, '名称': name, '代表角色等级': lv,
                       '委托日收入上界': cap, '委托24小时均摊铜每小时上界': cap / 24,
                       '委托候选': [dict(o, 键=key) for key, o in orders],
                       '回收空仓总收入包络': sum(g['空仓收入上界'] for g in market if g['阶段'] is not None and g['阶段'] <= st),
                       '可以买': [dict(g, 仅委托攒钱天数下界=math.ceil(g['cost'] / cap) if cap else None) for g in available],
                       '淬炼': fees, '淬炼当前可达各级全成功手续费下界': sum(f['铜每次'] for f in fees),
                       '淬炼仅委托攒钱天数下界': math.ceil(sum(f['铜每次'] for f in fees) / cap) if cap else None,
                       '出处': [CFG + 'liandong_level.json:stages/stage_names',
                         CFG + 'liandong_economy.json:daily_copper/daily_orders/orders', CFG + 'liandong_quench.json:steps',
                         'tools/reports/numbers/progression.json:阶段'],
                       '限制': '代表等级不是硬门；按实际最早物品阶段与最低接单等级筛选。委托交货耗时未知，不把24小时均摊当在线时薪；收入下界为0。'})
        if not cap or not available:
            issue('无收支:' + str(st), '此阶段未找到可交委托或可购物品')
    issue('后期消费证据', '商店以便民和基础设备为主；可重复淬炼不能证明后期值得花钱。需求频次和实际余额缺遥测，不按表格擅自涨价。')
    issue('探索时薪未验证', '结构箱可以持续探索获取，箱数每小时没有可靠上界；不能把单箱权重换成固定日收入。全局修改器与额外模组币源未穷尽。')
    issue('技能是收入', 'liandong_skills.coins_per_level 用于升级发钱，不是花钱：24_skills.js copper/apply。技能升级频率未知，不编时薪。')
    ledger = load('tools/scripts/economy_ledger.json')
    lrows = [r for r in ledger['行'] if r['结论'] != '不需管'] + ledger.get('补充', [])
    ins = [dict(r) for r in lrows if r.get('方向', '').startswith('入') or r.get('方向', '').startswith('出')]
    pending = [r for r in lrows if r.get('结论') == '存量待核']
    if pending:
        issue('底账存量待核', 'economy_ledger.json 仍有 %d 项存量待核（结构箱币、gateway 奖励、LC 村民币交易等），见 tools/reports/v6/结论.md' % len(pending))
    coin_rows = [r for r in numbers['层']['F'] if '箱币' in r['对象 ID']]
    reward_rows = [r for r in numbers['层']['F'] if '收藏档奖励' in r['对象 ID']]
    known = json.loads(KNOWN.read_text()) if KNOWN.exists() else {}
    unknown = [i for i in issues if not isinstance(known.get(i['键']), str) or not known[i['键']].strip()]
    namespaces = sorted({g['item'].split(':')[0] for g in buys + market} | {'lightmanscurrency'})
    report = {'卡': 'K26f', '证据': '静；Codex表格上下界推算，非实际玩家收入或玩家反馈',
              '口径': '每日委托按一次性批次组合；系统回收依正数Math.round逐批算至拒收。全服共享销量跨日减半，不把各品种同时特价包络当可实现收益。机器只取K26d条件上界，持续下界0，不仿真。',
              '阶段表': tables, '系统回收': market, '机器到商店': machines,
              '代码钱路底账': {'来源': 'tools/scripts/economy_ledger.json', '含方向行数': len(ins), '存量待核': len(pending), '补充': ledger.get('补充', [])},
              '结构箱币': coin_rows, '收藏首次收入': reward_rows,
              '技能升级收入': {'公式': '(新级*(新级+1)-旧级*(旧级+1))/2 * coins_per_level',
                          '系数': skills['coins_per_level'], '出处': [CFG + 'liandong_skills.json:coins_per_level', 'pack/kubejs/server_scripts/24_skills.js:copper']},
              '淬炼全成功手续费下界': sum(q['fee'] for q in quench['steps']),
              '覆盖': {'已查命名空间': namespaces, '分母': 81, '未覆盖列表': sorted(set(numbers['命名空间']['F']) - set(namespaces)), '未覆盖理由': '经济配置所列商品与K26d自动产物全连接；其余模组未发现本表直接铜币买卖入口，不代表额外币源已穷尽'},
              '问题': [dict(i, 已知理由=known.get(i['键'])) for i in issues], '未记录问题': unknown}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f'经济体检：覆盖{len(namespaces)}/81，阶段{len(tables)}，回收{len(market)}，机器卖出连接{len(machines)}；问题{len(issues)}，未记录{len(unknown)}')
    for i in unknown:
        print(i['键'], i['问题'])
    return 1 if unknown else 0


if __name__ == '__main__':
    raise SystemExit(main())
