#!/usr/bin/env python3
"""XH4 成长节奏预算，沿用已独立复核的候选阶归属，仅提供静态证据。"""
from pathlib import Path
import hashlib
import json
import math
import argparse

root = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output', type=Path, help='将本次预算JSON写入指定路径，保留XH4历史证据')
args = parser.parse_args()


def read(name):
    return json.loads((root / name).read_text())


c = read('pack/kubejs/config/liandong_level.json')
j = read('pack/kubejs/config/liandong_journey.json')
cols = read('pack/kubejs/config/liandong_collections.json')['collections']
museum = read('pack/kubejs/config/liandong_museum.json')
progression = read('tools/reports/numbers/progression.json')['阶段']
rows = []


def add(key, source, xp, stage, owner, dedup, evidence='已接线，生存来源待所属卡验证'):
    rows.append({'来源键': key, '类别': source, '标价': xp, '解锁阶索引候选': stage,
                 '承接': owner, '去重': dedup, '实证状态': evidence})


for category in c['skill_directions']:
    cap = read(f'pack/kubejs/data/liandong/puffish_skills/categories/{category}/experience.json')['level_limit']
    for level in range(1, min(cap, c['sources']['skills']['implemented_level_limit']) + 1):
        add(f'skill/{category}/{level}', 'skills', c['sources']['skills']['levels'][level - 1],
            0, 'XH5/M4', '本人原生技能等级；活跃技能均可从安身训练', '当前首段等级读取已实现；后段奖励、自然升满与耗时未测')

boss_stages = {row['id']: row['source_stage'] for row in c['bosses']}
for collection in cols:
    item_stages = [progression[target]['阶'] for target in collection['targets'] if target in progression]
    known_boss_stages = [boss_stages[target] for target in collection['targets'] if target in boss_stages]
    candidates = item_stages or known_boss_stages
    stage = min(candidates) if candidates else None
    for tier, price in enumerate(c['sources']['collections']['tiers'], 1):
        add(f'collection/{collection["id"]}/{tier}', 'collections', price, stage,
            'XH13/M2/M3/M4', f'liandong_col_claimed/{collection["id"]}/{tier}')

for row in c['bosses']:
    add('boss/' + row['id'], 'bosses', row['xp'], row['source_stage'], 'XH6/M2/M3', '本人原生首杀统计')
for row in c['gates']:
    stage = 2 if '/clear_boss_' not in row['id'] and '/deep_' not in row['id'] else 6
    add('gate/' + row['id'], 'gates', row['xp'], stage, 'M2/M3', '本人原生通关进度')

for row in j['advancements']:
    stage, identifier = row['stage'], row['id']
    if 'twilight' in identifier:
        stage = max(stage, 3)
    if 'undergarden' in identifier:
        stage = max(stage, 4)
    if 'nether' in identifier or 'blaze' in identifier:
        stage = max(stage, 2)
    if any(word in identifier for word in ['end_city', 'enter_the_end', 'dragon', 'shulker', 'elytra']):
        stage = max(stage, 6)
    add('journey/' + identifier, row['source'], row['xp'], stage, 'XH13/XH6/M2/M3',
        '本人原生进度ID；stage为预算候选，真实使用与维度依所属卡验证')

for key, award in c['awards'].items():
    if award['period'] == 'week':
        continue
    stage = 6
    owner, evidence = 'M2/M3/M4', '已接线，后续来源待当期实证'
    if award['source'] == 'museum':
        stage = None
        for category in museum['categories']:
            prefix = 'liandong:museum_' + category['id'] + '_'
            if key.startswith(prefix):
                item = category['items'][int(key[len(prefix):]) - 1]
                item_stage = progression.get(item, {}).get('阶')
                if item_stage is not None:
                    stage = max(museum['min_stage'], item_stage)
    elif award['source'] == 'research':
        stage, owner, evidence = 0, 'XH7', '经验接口已实现；真实研究待XH7'
    elif key.startswith('liandong:stage0_'):
        stage, owner, evidence = 0, 'XH12/XH7', '首段真实进度一次性经验补给'
    add('award/' + key, award['source'], award['xp'], stage, owner, 'ld_level_awards/' + key, evidence)

assert len({row['来源键'] for row in rows}) == len(rows)
for row in rows:
    if row['解锁阶索引候选'] is None:
        row['实证状态'] = '候选阶未知，排除前阶覆盖，待所属卡查证'

def required_xp(level):
    count = level - 1
    return count * c['xp_curve']['first'] + c['xp_curve']['step'] * count * (count - 1) // 2


def level_at(total):
    return max(level for level in range(1, c['max_level'] + 1) if required_xp(level) <= total)


milestone_cap = c['growth']['milestone_cap']
activity_cap = c['growth']['activity_cap']
total_budget = required_xp(c['max_level'])
nominal = sum(row['标价'] for row in rows)
summary = {kind: sum(row['标价'] for row in rows if row['类别'] == kind)
           for kind in sorted({row['类别'] for row in rows})}
assert milestone_cap + activity_cap == total_budget
assert nominal >= milestone_cap
known_total = sum(row['标价'] for row in rows if row['解锁阶索引候选'] is not None)
assert known_total >= milestone_cap, '未知候选全部排除后也须能填满里程碑池'
coverage = []
for stage, level in enumerate(c['stages'][1:], 1):
    available = sum(row['标价'] for row in rows
                    if row['解锁阶索引候选'] is not None and row['解锁阶索引候选'] < stage)
    milestone = min(available, milestone_cap)
    activity = max(0, required_xp(level) - milestone)
    coverage.append({'目标阶索引': stage, '等级': level, '累计需要': required_xp(level),
                     '前阶名义里程碑候选': available, '需要行为交付': activity,
                     '预算覆盖': activity <= activity_cap,
                     '耗时及自然可达': '待当阶真实路线验证，候选阶与高档训练均不构成自然可达证据'})
assert all(row['预算覆盖'] for row in coverage)
# 最高档收藏是当前长期预算的大头，删除整组必须暴露缺口。
without_collections = sum(row['标价'] for row in rows if row['类别'] != 'collections')
missing = total_budget - min(milestone_cap, without_collections) - activity_cap
assert missing > 0

# 给出可逐项核对的低成本叠加压力样本，次数只是输入，不带时长含义。
samples = []
for name, skills, collections, milestones, exploration, activity, research in [
        ('采集叠加', 3, 6, 8, 4, 100, False),
        ('科技叠加', 4, 8, 10, 4, 150, True),
        ('魔法叠加', 4, 6, 10, 6, 100, True),
        ('刻意混合低成本目标压力', 8, 12, 20, 12, 250, True)]:
    sources = {'skills': sum(c['sources']['skills']['levels'][:skills]),
               'collections': collections * c['sources']['collections']['tiers'][0],
               'milestones': milestones * 3, 'exploration': exploration * 2,
               'activity': activity, 'research': c['growth']['research_xp'] if research else 0}
    total = sum(sources.values())
    samples.append({'样本': name, '技能输入': f'单系前{skills}级', '收藏输入': f'{collections}种首档',
                    '首次目标数': milestones, '首达数': exploration,
                    '来源经验': sources, '累计': total, '等级': level_at(total),
                    '到下级': required_xp(level_at(total) + 1) - total,
                    '证据': '静态输入压力，未证明操作可达、成本或耗时'})

inputs = ['pack/kubejs/config/liandong_level.json', 'pack/kubejs/config/liandong_journey.json',
          'pack/kubejs/config/liandong_collections.json', 'pack/kubejs/config/liandong_museum.json',
          'tools/reports/numbers/progression.json', 'tools/scripts/xh4_budget.py']
inputs += [f'pack/kubejs/data/liandong/puffish_skills/categories/{cat}/experience.json'
           for cat in c['skill_directions']]
report = {'卡': 'XH4节奏修订', '证据等级': '静', '状态': '数值候选，四路线真实耗时待测',
          '逐级成本': '200+(当前等级−1)', '总预算': total_budget,
          '里程碑上限': milestone_cap, '行为交付上限': activity_cap,
          '两池占比': [milestone_cap / total_budget, activity_cap / total_budget],
          '名义来源': nominal, '已知候选阶来源': known_total, '来源汇总': summary,
          '候选阶未知标价': sum(row['标价'] for row in rows if row['解锁阶索引候选'] is None),
          '逐级表': [{'等级': level, '累计经验': required_xp(level),
                      '升下级成本': 0 if level == c['max_level'] else 200 + level - 1}
                     for level in range(1, c['max_level'] + 1)],
          '晋升覆盖': coverage, '低成本叠加压力': samples,
          '删除来源反证': {'删除': 'collections整组', '剩余里程碑': without_collections,
                          '缺口': missing, '检测': '失败符合预期'},
          '周软额度': {'全额': c['weekly_cap'], '之后': '20%，零头持久保存',
                     '填满行为池全额周数假设': math.ceil(activity_cap / c['weekly_cap']),
                     '说明': '超额仍有收益，无周等待或每日升级限制。周数为预算换算，非晋升耗时'},
          '来源': rows,
          '输入哈希': {name: hashlib.sha256((root / name).read_bytes()).hexdigest() for name in inputs}}
report['未实现技能奖励等级'] = {category: read(f'pack/kubejs/data/liandong/puffish_skills/categories/{category}/experience.json')['level_limit'] - c['sources']['skills']['implemented_level_limit'] for category in c['skill_directions']}
directory = root / 'tools/reports/xh4'
output = root / args.output if args.output else directory / '节奏预算.json'
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
lines = ['# XH4 成长节奏候选预算', '',
         '普通新档首60分钟约Lv1→Lv2为验收目标，四路线真实15/30/60分钟证据均待测。', '',
         f'当前Lv升到下级需200+(Lv−1)经验，Lv300累计{total_budget}。里程碑池{milestone_cap}、行为交付池{activity_cap}，约80/20。', '',
         '技能升级综合经验按逐级表3、4、5、6、8…640计价。收藏五档2、8、40、160、750。首次目标按登记段3/8/15，首达2/10/30，首次研究15，典藏35。原生技能能力、收藏钱物和装备成长沿用。', '',
         '高档收藏与技能需要更多行为，后段预算已经加回。来源标价只表示选择池，前阶候选包含尚未实测的高档训练，不能据此定晋升耗时。', '',
         '| 晋升到阶 | 等级 | 累计经验 | 前阶候选 | 需要行为交付 |', '|---|---|---|---|---|']
for row in coverage:
    lines.append(f'| {row["目标阶索引"] + 1} | {row["等级"]} | {row["累计需要"]} | {row["前阶名义里程碑候选"]} | {row["需要行为交付"]} |')
lines += ['', f'总标价{nominal}，未知候选阶标价{report["候选阶未知标价"]}均从前阶覆盖排除。删收藏整组后缺{missing}，反证检测符合预期。', '',
          '## 晋升期间的内容与定稿条件', '',
          'Lv10当前候选累计1836。M1生产与技能由XH5/XH13承接，魔法/科技研究由XH7承接，装备与战斗由XH6承接，钱与服务由XH8承接。四条路线均需交出不同玩法的小进步和晋升前可用经验，XH12收完整旅程实证。', '',
          'M2/M3逐阶提供生产、研究、装备、收藏的当期来源证据，经验必须在晋升前取得。Lv10与后续晋升耗时等待内容量、路线与负载证据后定稿，当前没有固定耗时结论。', '',
          '## 旧档与边界', '',
          '旧累计经验保留，等级按公开新曲线重算，旧等级写入独立审计。改价补足额独立保存使后续新行为经验持续累加。已领奖、原始迁移审计和阶位凭证保留，当前等级资格单独核验。仅隔离副本测试，正式转换待单独授权。', '',
          '源内两池和周递减保留，跨级余数全部进入累计。15/30/60分钟自然路线待测，计算压力样本与接口场景均不承担耗时证明。']
if not args.output:
    (directory / '节奏预算.md').write_text('\n'.join(lines) + '\n')
print(json.dumps({key: report[key] for key in ['总预算', '名义来源', '来源汇总', '晋升覆盖', '删除来源反证']}, ensure_ascii=False, indent=2))
