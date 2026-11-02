#!/usr/bin/env python3
"""设计资料库的只读基线；只写 tools/reports/knowledge 和生成的覆盖表。

python3 tools/scripts/knowledge_index.py          生成版本、对象与批次索引
python3 tools/scripts/knowledge_index.py --check  核实指纹、全集、批次和缺口
python3 tools/scripts/knowledge_index.py --show createaddition  查一个模组的入口
不下载、不起服，不修改 Claude 的全量台账与人工资料。
"""
import argparse
import collections
import hashlib
import io
import json
from pathlib import Path
import sys
import zipfile

try:
    import tomllib
except ImportError:
    # 本机 Python 3.9 的 pip 自带；已在 Z0 实际核实，不安装依赖。
    from pip._vendor import tomli as tomllib

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/reports/knowledge'
DOC = ROOT / 'docs/资料库/覆盖表.md'
DUMP = ROOT / 'tools/reports/costaudit/x4dump.json'
LEDGER = ROOT / 'tools/reports/costaudit/full.json'
STATIC = ROOT / 'tools/reports/registry/snapshot.json'
KINDS = {'items': '物品', 'blocks': '方块', 'entities': '实体类型'}

# 批次是覆盖责任，不是一个窗口的工作量；每次只开一个模组或一个有界切片。
GROUPS = [
    ('01', '电力与动力衔接', 'createaddition create-diesel-generators flux-networks immersive-aircraft'),
    ('02', '机械动力及加工物流', 'create create-connected create-ore-excavation create-enchantment-industry create-dragons-plus create-deco copycats'),
    ('03', '通用机械', 'mekanism mekanism-generators mekanism-tools'),
    ('04', '应用能源与附属', 'ae2 applied-mekanistics applied-energistics-2-wireless-terminals'),
    ('05', '新生魔艺与附属', 'ars-nouveau ars-additions ars-creo'),
    ('06', '铁魔法', 'irons-spells-n-spellbooks'),
    ('07', '装备附魔与饰品', 'apotheosis apothic-attributes apothic-enchanting apothic-spawners artifacts relics-mod'),
    ('08', '怪物首领与讨伐', 'borninchaos l_enders-cataclysm mowzies-mobs mutant-monsters friends-and-foes-forge gateways-to-eternity'),
    ('09', '独立维度', 'the-twilight-forest the-undergarden'),
    ('10', '农业加工与烹饪', 'farmers-delight cultural-delights oceans-delight brewin-and-chewin lets-do-vinery lets-do-herbalbrews cooking-for-blockheads butchery slice-and-dice create-central-kitchen'),
    ('11', '资源蜜蜂', 'productivebees productive-bees-genesis'),
    ('12', '动物垂钓与女仆', 'naturalist tide touhou-little-maid'),
    ('13', '季节体温饮食与月相', 'serene-seasons cold-sweat spice-of-life-onion enhanced-celestials'),
    ('14', '地形结构与探索', 'terralith tectonic when-dungeons-arise dungeons-and-taverns yungs-better-desert-temples yungs-better-dungeons yungs-better-end-island yungs-better-jungle-temples yungs-better-mineshafts yungs-better-nether-fortresses yungs-better-ocean-monuments yungs-better-strongholds yungs-better-witch-huts yungs-bridges yungs-extras natures-compass explorers-compass lootr'),
    ('15', '建筑装饰与生活交互', 'another-furniture handcrafted supplementaries macaws-bridges macaws-doors macaws-fences-and-walls macaws-furniture macaws-lights-and-lamps macaws-paths-and-pavings macaws-roofs macaws-stairs macaws-trapdoors macaws-windows'),
    ('16', '经济背包旅行与成长', 'lightmans-currency sophisticated-backpacks waystones corpse skills'),
    ('17', '本包规则与多人管理', 'kubejs almostunified ftb-chunks-forge ftb-essentials ftb-ranks-forge ftb-teams-forge ftb-ultimine-forge ftb-xmod-compat grieflogger'),
    ('18', '客户端信息与操作', 'appleskin jade jei justenoughcharacters clientsort mouse-tweaks i18nupdatemod almanac'),
    ('19', '性能与运维影响', 'chunky clumps dynamic-fps entityculling ferrite-core immediatelyfast leaves-be-gone lithium lmd modernfix scalablelux servercore sodium spark'),
    ('20', '前置库与接口', 'architectury-api balm cloth-config corgilib creativecore curios data-anchor ftb-library-forge geckolib glitchcore guideme irons-lib kotlin-for-forge lionfish-api lithostitched moonlight patchouli placebo playeranimator puzzles-lib resourceful-lib rhino shatterbyte-lib sophisticated-core supermartijn642s-config-lib yungs-api'),
]


def relative(path):
    return str(path.relative_to(ROOT))


def digest(path, algorithm='sha256'):
    h = hashlib.new(algorithm)
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def load(path):
    return json.loads(path.read_text())


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def inputs():
    files = set((ROOT / 'pack').rglob('*'))
    files = {p for p in files if p.is_file()}
    files.update([DUMP, LEDGER, STATIC, ROOT / 'dist/release.json', Path(__file__).resolve()])
    # 只登记模组 jar；不碰世界、玩家、运行日志与凭据。
    for folder in ['test-server/mods', 'tools/client-test/mods']:
        files.update((ROOT / folder).glob('*.jar'))
    return {relative(p): digest(p) for p in sorted(files)}


def jar_info(zf, prefix='', depth=0):
    mods, books, data_types = [], [], collections.Counter()
    names = zf.namelist()
    meta = next((n for n in ['META-INF/neoforge.mods.toml', 'META-INF/mods.toml'] if n in names), None)
    impl = ''
    if 'META-INF/MANIFEST.MF' in names:
        fields = {}
        for line in zf.read('META-INF/MANIFEST.MF').decode(errors='replace').splitlines():
            if ': ' in line:
                key, value = line.split(': ', 1)
                fields[key] = value
        impl = fields.get('Implementation-Version', '')
    if meta:
        document = tomllib.loads(zf.read(meta).decode())
        for mod in document.get('mods', []):
            version = str(mod.get('version', ''))
            resolved = impl if version == '${file.jarVersion}' else version
            mods.append({'模组ID': mod['modId'], '名称': mod.get('displayName', mod['modId']),
                         '声明版本': version, '解析版本': resolved if '${' not in resolved else None,
                         '项目链接': mod.get('displayURL'), '元数据位置': prefix + meta})
    for name in names:
        parts = name.split('/')
        if name.startswith('data/') and name.endswith('.json') and len(parts) > 3:
            kind = '/'.join(parts[2:4]) if parts[2] in ('worldgen', 'tags', 'neoforge') else parts[2]
            data_types[kind] += 1
        if name.endswith(('.json', '.md')) and any(s in name for s in ['/patchouli_books/', '/ponder/', '/guides/', '/guidebook/']):
            books.append(prefix + name)
        if name.startswith('META-INF/jarjar/') and name.endswith('.jar'):
            if depth >= 4:
                raise ValueError('内嵌 jar 超出四层，须显式处理：' + prefix + name)
            with zipfile.ZipFile(io.BytesIO(zf.read(name))) as nested:
                m, b, counts = jar_info(nested, prefix + name + '!', depth + 1)
                mods.extend(m)
                books.extend(b)
                data_types.update(counts)
    return mods, books, data_types


def build():
    dump, ledger, static = load(DUMP), load(LEDGER), load(STATIC)
    members = [slug for _, _, slugs in GROUPS for slug in slugs.split()]
    if len(members) != len(set(members)):
        raise ValueError('批次有重复模组')
    group_of = {slug: group for group, _, slugs in GROUPS for slug in slugs.split()}
    manifests, errors = [], []
    for path in sorted((ROOT / 'pack/mods').glob('*.pw.toml')):
        data = tomllib.loads(path.read_text())
        slug = path.name.removesuffix('.pw.toml')
        if slug not in group_of:
            raise ValueError('未分配批次：' + slug)
        local = [base / data['filename'] for base in [ROOT / 'test-server/mods', ROOT / 'tools/client-test/mods']]
        found = [p for p in local if p.exists()]
        hashes = {relative(p): digest(p, data['download']['hash-format']) for p in found}
        if any(h != data['download']['hash'] for h in hashes.values()):
            errors.append('jar 与清单哈希不同：' + slug)
        mods, books, counts = [], [], {}
        if found:
            with zipfile.ZipFile(found[0]) as zf:
                mods, books, counts = jar_info(zf)
        manifests.append({'清单标识': slug, '名称': data['name'], '侧别': data['side'], '批次': group_of[slug],
                          '清单路径': relative(path), '文件名': data['filename'], '本地jar': list(hashes),
                          '清单哈希': data['download']['hash'], '哈希算法': data['download']['hash-format'],
                          '哈希一致': bool(found) and all(h == data['download']['hash'] for h in hashes.values()),
                          '下载地址': data['download'].get('url'), '更新标识': data.get('update', {}),
                          '模组声明': mods, '手册与思索候选': books, '数据文件类别': dict(counts),
                          '资料状态': '待建档', '缺口': ['本地未找到jar'] if not found else ([] if mods else ['未找到NeoForge模组声明'])})
    if set(members) != {m['清单标识'] for m in manifests}:
        raise ValueError('批次含已不在包中的模组')
    if errors:
        raise ValueError('；'.join(errors))
    objects = collections.defaultdict(lambda: {'已导出': {k: [] for k in KINDS.values()}, '静态候选': {}})
    for key, label in KINDS.items():
        for row in dump[key]:
            value = row['id'] if isinstance(row, dict) else row
            if key == 'items' and value == 'minecraft:air':
                continue
            objects[value.split(':')[0]]['已导出'][label].append(value)
    # 静态物品/方块/实体含贴图、语言等假阳性，绝不作为真实全集补入。
    for key, values in static['registries'].items():
        if key in KINDS:
            continue
        for value in values:
            objects[value.split(':')[0]]['静态候选'].setdefault(key, []).append(value)
    declared = collections.defaultdict(set)
    for mod in manifests:
        for declaration in mod['模组声明']:
            declared[declaration['模组ID']].add(mod['清单标识'])
    for namespace, body in objects.items():
        for values in body['已导出'].values():
            values.sort()
        for values in body['静态候选'].values():
            values.sort()
        body['命名空间'] = namespace
        body['声明相同ID的清单'] = sorted(declared[namespace])
        body['归属说明'] = '声明ID匹配只是入口；内嵌库、数据包和本包命名空间须逐项确认归属'
        write(OUT / 'objects' / (namespace + '.json'), body)
    # 输入发生删除时清理本工具自己的旧索引，人工资料从不放在这个目录。
    for old in (OUT / 'objects').glob('*.json'):
        if old.stem not in objects:
            old.unlink()
    totals = {label: sum(len(o['已导出'][label]) for o in objects.values()) for label in KINDS.values()}
    ledger_ids = {r['id'] for r in ledger}
    dump_ids = {r['id'] for r in dump['items'] if r['id'] != 'minecraft:air'}
    if ledger_ids != dump_ids or len(ledger_ids) != len(ledger):
        raise ValueError('旧台账与导出物品全集不一致，禁止静默合并')
    release = load(ROOT / 'dist/release.json')
    published = {Path(p).name for p in release['files'] if p.startswith('mods/')}
    catalog = {'口径': '设计资料索引，不代表机制已掌握；静态候选不是运行时全集',
               '来源指纹': inputs(), '真实注册表来源': relative(DUMP),
               '运行时新鲜度': '旧导出缺少当时完整源哈希，不能证明与当前源完全一致；本卡未起服',
               '分发参照版本': release['version'], '线上说明': '仅对照本地服务端分发清单；客户端专用缺项不等于未发布，未读取当前线上配置',
               '分发未含的源jar': sorted(m['文件名'] for m in manifests if m['文件名'] not in published),
               '计数': {'模组清单': len(manifests), '本地缺jar': sum(not m['本地jar'] for m in manifests),
                        '命名空间': len(objects), **totals, '配方': len(dump['recipes'])},
               '尚缺专门枚举': ['实际存活生物分类与属性', '法术与魔符', '仪式', '交易', '蜜蜂品种与基因', '化学品', '动态装备词缀与遗物能力', '代码生成的玩法内容'],
               '模组': manifests,
               '批次': [{'批次': key, '名称': title, '清单标识': slugs.split()} for key, title, slugs in GROUPS],
               '命名空间': {ns: {'索引路径': relative(OUT / 'objects' / (ns + '.json')),
                                '已导出计数': {k: len(v) for k, v in o['已导出'].items()},
                                '静态候选计数': {k: len(v) for k, v in o['静态候选'].items()},
                                '声明相同ID的清单': sorted(declared[ns])} for ns, o in sorted(objects.items())}}
    write(OUT / 'catalog.json', catalog)
    lines = ['# 资料覆盖表（生成文件）', '', '> 由 `knowledge_index.py` 生成；人工结论写在模组档案，不能手改本表。', '',
             '## 口径', '', '这是待补资料的分母，不是完成率。所有模组初始均为“待建档”；旧台账仅有来源/用途分类。',
             f"源清单 {len(manifests)}；旧导出物品 {totals['物品']}、方块 {totals['方块']}、实体类型 {totals['实体类型']}（含弹射物等，不等于生物数）。",
             '原版空气物品不计，空气方块仍在方块全集。静态其他注册表仅记候选；未运行本次运行时全量导出。',
             '批次01–20覆盖全部清单；原版、本包与无同名声明的命名空间另列在表后，不按清单数量冒充覆盖。', '',
             '## 模组分批队列', '', '| 批次 | 内容 | 清单数 |', '|---|---|---:|']
    lines += [f'| {key} | {title} | {len(slugs.split())} |' for key, title, slugs in GROUPS]
    lines += ['', '每个批次分多个窗口，按机制复杂度和阅读量定范围，小模组可合卡，不按对象数硬切。各方向入口与跨方向轮换见[执行路线](执行路线.md)，不先清完整个科技方向。', '',
              '## 全部清单', '', '| 批次 | 清单标识 | 模组ID（含内嵌） | 声明解析版本 | 本地证据 |', '|---|---|---|---|---|']
    for m in sorted(manifests, key=lambda m: (m['批次'], m['清单标识'])):
        versions = '、'.join(d['解析版本'] or '未解析' for d in m['模组声明']) or '待查'
        ids = '、'.join(d['模组ID'] for d in m['模组声明']) or '待查'
        state = 'jar哈希一致，机制待查' if m['哈希一致'] else '缺jar，待补'
        lines.append(f"| {m['批次']} | `{m['清单标识']}` | {ids} | {versions} | {state} |")
    lines += ['', '## 无同名模组声明的对象命名空间', '',
              '不直接判成独立模组或无效对象。后续确认原版、本包数据、内嵌库、结构数据包或其他别名归属。', '',
              '| 命名空间 | 旧导出物品/方块/实体类型 | 静态其他候选数 |', '|---|---|---:|']
    for ns, o in sorted(objects.items()):
        if not declared[ns]:
            counts = '/'.join(str(len(o['已导出'][k])) for k in KINDS.values())
            lines.append(f"| `{ns}` | {counts} | {sum(len(v) for v in o['静态候选'].values())} |")
    lines += ['', '## 明确缺口', '', '本地缺jar：' + '、'.join(m['清单标识'] for m in manifests if not m['本地jar']) + '。',
              '内嵌模组声明已递归登记；不把英文语言键、贴图模型直接当真实物品。',
              '数值、特殊交互、机制链、完整生物分类、代码注册内容与当前线上有效配置仍待后续卡。',
              '本地分发1.0.7只作版本差异参照；新源存在未发布内容，不据此宣称线上已生效。', '']
    DOC.parent.mkdir(parents=True, exist_ok=True)
    DOC.write_text('\n'.join(lines))
    print('基线已生成：' + json.dumps(catalog['计数'], ensure_ascii=False))


def check():
    catalog = load(OUT / 'catalog.json')
    current = inputs()
    changed = sorted(k for k in set(current) | set(catalog['来源指纹']) if current.get(k) != catalog['来源指纹'].get(k))
    if changed:
        raise ValueError('基线已过期：' + '、'.join(changed[:8]))
    expected_manifests = {p.name.removesuffix('.pw.toml') for p in (ROOT / 'pack/mods').glob('*.pw.toml')}
    if expected_manifests != {m['清单标识'] for m in catalog['模组']}:
        raise ValueError('清单遗漏或多出')
    sets = {k: [] for k in KINDS.values()}
    candidates = collections.defaultdict(list)
    for ns, row in catalog['命名空间'].items():
        body = load(ROOT / row['索引路径'])
        if body['命名空间'] != ns:
            raise ValueError('命名空间错位：' + ns)
        for label, values in body['已导出'].items():
            if any(v.split(':')[0] != ns for v in values) or len(values) != len(set(values)):
                raise ValueError('对象归属或重复错误：' + ns)
            sets[label].extend(values)
            if len(values) != row['已导出计数'][label]:
                raise ValueError('对象计数不一致：' + ns)
        for key, values in body['静态候选'].items():
            if any(v.split(':')[0] != ns for v in values) or len(values) != len(set(values)):
                raise ValueError('静态候选归属或重复错误：' + ns)
            candidates[key].extend(values)
            if len(values) != row['静态候选计数'][key]:
                raise ValueError('静态候选计数不一致：' + ns)
    dump = load(DUMP)
    for key, label in KINDS.items():
        expected = {r['id'] if isinstance(r, dict) else r for r in dump[key]}
        if key == 'items':
            expected.discard('minecraft:air')
        if set(sets[label]) != expected or len(sets[label]) != len(expected):
            raise ValueError('全集遗漏或重复：' + label)
        if catalog['计数'][label] != len(expected):
            raise ValueError('总计错误：' + label)
    for key, values in load(STATIC)['registries'].items():
        if key not in KINDS and (set(candidates[key]) != set(values) or len(candidates[key]) != len(set(values))):
            raise ValueError('静态其他候选遗漏：' + key)
    if catalog['计数']['模组清单'] != len(expected_manifests) or catalog['计数']['命名空间'] != len(catalog['命名空间']):
        raise ValueError('清单或命名空间总计错误')
    covered = [slug for b in catalog['批次'] for slug in b['清单标识']]
    manifests = [m['清单标识'] for m in catalog['模组']]
    if set(covered) != set(manifests) or len(covered) != len(set(covered)):
        raise ValueError('批次未完整覆盖清单')
    print('静态自检通过：源指纹、物品/方块/实体全集、命名空间归属、20批次全覆盖；本地缺jar与机制未知仍保留。')
    print(json.dumps(catalog['计数'], ensure_ascii=False))


def show(slug):
    c = load(OUT / 'catalog.json')
    mod = next((m for m in c['模组'] if m['清单标识'] == slug or any(d['模组ID'] == slug for d in m['模组声明'])), None)
    if mod is None:
        raise ValueError('未找到清单或模组ID：' + slug)
    value = {k: v for k, v in mod.items() if k != '手册与思索候选'}
    value['手册与思索候选数'] = len(mod['手册与思索候选'])
    value['手册与思索候选前五'] = mod['手册与思索候选'][:5]
    value['对象入口'] = {d['模组ID']: c['命名空间'].get(d['模组ID']) for d in mod['模组声明'] if d['模组ID'] in c['命名空间']}
    print(json.dumps(value, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--check', action='store_true', help='核对基线')
    group.add_argument('--show', metavar='清单标识或模组ID', help='读取一个模组入口')
    args = parser.parse_args()
    try:
        if args.check:
            check()
        elif args.show:
            show(args.show)
        else:
            build()
    except (ValueError, OSError, KeyError, zipfile.BadZipFile) as error:
        sys.exit('资料索引失败：' + str(error))
