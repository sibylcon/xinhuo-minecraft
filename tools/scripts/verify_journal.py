#!/usr/bin/env python3
# 已停用：10-27 用户取消手记；仅保留历史校验实现，不纳入现行验收。
"""已停用的 E13 手记静态自检；历史实现与证据保留，不适用于删除后的源。"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
K = ROOT / 'pack/kubejs'
errors = []
def check(ok, message):
    if not ok:
        errors.append(message)
def read(p):
    return json.loads(p.read_text())
def reward_free(value, path):
    if isinstance(value, dict):
        for key, child in value.items():
            check(key not in {'rewards', 'reward', 'turnin'}, f'{path} 含奖励或交付字段 {key}')
            reward_free(child, path)
    elif isinstance(value, list):
        for child in value:
            reward_free(child, path)

def main():
    book = read(ROOT / 'pack/patchouli_books/liandong_journal/book.json')
    reward_free(book, '书本定义')
    check(book['use_resource_pack'] and not book['show_progress'] and not book['show_toasts'], '书本主题配置不合护栏')
    entries = ROOT / 'pack/patchouli_books/liandong_journal/en_us/entries'
    registry = read(ROOT / 'tools/reports/stage5/registry-snapshot.json')['registries']
    items = set(registry['items'])
    titles = read(K / 'config/journal_titles.json')
    opening, discovery, pages, used = [], [], 0, set()
    for p in sorted(entries.glob('*.json')):
        e = read(p)
        reward_free(e, p.name)
        check(e.get('read_by_default') is True, p.name + ' 有未读催促标记')
        check(e['icon'] in items, p.name + ' 图标物品不存在')
        check(e['category'] == 'patchouli:notes', p.name + ' 目录错误')
        pages += len(e['pages'])
        for page in e['pages']:
            text = page.get('text', '')
            check(page['type'] == 'patchouli:text', p.name + ' 页类型错误')
            for label in ['是什么', '在本服能干嘛', '可以试试']:
                check(text.count(label) == 1, p.name + ' 三段不齐：' + label)
            what = text.split('是什么', 1)[-1].split('在本服能干嘛', 1)[0]
            check(len(re.findall('[。！？]', what)) <= 2, p.name + ' 介绍超过两句')
            prose = re.sub(r'\$\([^)]*\)|/[a-z]+', '', text + page.get('title', '') + e['name'])
            check(not re.search('[A-Za-z]', prose), p.name + ' 正文残留英文')
            check(not any(word in prose for word in ['必须', '领取奖励', '完成任务']), p.name + ' 存在强制措辞')
        if 'advancement' not in e:
            opening.append(p.stem)
            continue
        discovery.append(p.stem)
        check(e.get('secret') is True, p.name + ' 未隐藏锁定条目')
        adv = e['advancement']
        used.add(adv)
        check(titles.get(adv) == e['name'], p.name + ' 动作栏标题不一致')
        ap = K / ('data/liandong/advancement/' + adv.split(':')[1] + '.json')
        check(ap.exists(), p.name + ' 缺解锁进度')
        if not ap.exists():
            continue
        a = read(ap)
        reward_free(a, ap.name)
        check('display' not in a and 'parent' not in a, ap.name + ' 不应显示原版提示或进度树')
        check(a.get('requirements') == [['discovered']] and set(a['criteria']) == {'discovered'}, ap.name + ' 条件结构错误')
        c = a['criteria']['discovered']
        trigger, cond = c['trigger'], c.get('conditions', {})
        if trigger == 'minecraft:inventory_changed':
            predicates = cond.get('items', [])
            check(bool(predicates), ap.name + ' 空物品条件')
            for predicate in predicates:
                check(set(predicate) == {'items'}, ap.name + ' 出现未审核的物品条件')
                check(predicate['items'] in items, ap.name + ' 物品不可达')
        elif trigger == 'minecraft:location':
            conditions = cond.get('player', [])
            check(len(conditions) == 1 and conditions[0].get('condition') == 'minecraft:location_check', ap.name + ' 位置条件错误')
            structure = conditions[0]['predicate'].get('structures')
            check(structure in registry['structures'], ap.name + ' 结构不可达')
        else:
            check(trigger == 'minecraft:fishing_rod_hooked' and cond == {}, ap.name + ' 触发器未审核')
    check(set(opening) == {'first_night', 'land', 'village'}, '开篇应恰好三页')
    check(len(discovery) >= 16 and pages <= 40, '发现页不足或全书超过四十页')
    lines = [('wheat','soup'), ('leather','wax'), ('catch','cod'), ('alloy','precision'), ('circuit','storage'), ('ruins','naga'), ('gem','resonance'), ('ink','book')]
    check(all(set(pair) <= set(discovery) for pair in lines), '八条模组线未各覆盖两页')
    check(used == set(titles), '动作栏表存在遗漏或多余条目')
    actual = {'liandong:journal/' + p.stem for p in (K / 'data/liandong/advancement/journal').glob('*.json')}
    check(used == actual, '存在未使用或缺失进度')
    check(not (ROOT / 'pack/config/ftbquests').exists(), '旧定义仍在包内')
    for p in (ROOT / 'pack').rglob('*'):
        if p.is_file() and p.suffix in {'.json', '.js', '.toml', '.snbt', '.md'} and '.git' not in p.parts:
            check(not re.search('任务书|ftbquests|open_book', p.read_text()), '旧入口残留：' + str(p.relative_to(ROOT)))
    report = {'来源': 'Codex 静态自检；注册表引用阶段五真实快照，当前运行可达性另见端测', '常驻页': len(opening), '发现页': len(discovery), '总页数': pages, '错误': errors, '通过': not errors}
    target = ROOT / 'tools/reports/e13/verify-journal.json'
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(report, ensure_ascii=False))
    return int(bool(errors))

if __name__ == '__main__':
    raise SystemExit('已停用：手记已整体下线；历史证据见 tools/reports/e13/。')

