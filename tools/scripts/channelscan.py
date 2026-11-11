#!/usr/bin/env python3
"""V4 离线通道扫描。常量池命中表示待核查引用，不能单凭引用断言效果生效。"""
import argparse
from collections import Counter, defaultdict
import hashlib
import io
import json
from pathlib import Path
import re
import struct
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent


def constants(raw):
    """读取 JVM 常量池 UTF8，保留完整方法名及类名，不导入有副作用的脚本。"""
    if raw[:4] != b'\xca\xfe\xba\xbe':
        raise ValueError('非法 class 文件')
    count = struct.unpack_from('>H', raw, 8)[0]
    offset, index, values = 10, 1, set()
    sizes = {3: 4, 4: 4, 5: 8, 6: 8, 7: 2, 8: 2, 9: 4, 10: 4,
             11: 4, 12: 4, 15: 3, 16: 2, 17: 4, 18: 4, 19: 2, 20: 2}
    while index < count:
        tag = raw[offset]
        offset += 1
        if tag == 1:
            length = struct.unpack_from('>H', raw, offset)[0]
            offset += 2
            values.add(raw[offset:offset + length].decode('utf-8', errors='replace'))
            offset += length
        else:
            offset += sizes[tag]
            if tag in (5, 6):
                index += 1
        index += 1
    return values


def jar_mod(z, fallback):
    for name in ('META-INF/neoforge.mods.toml', 'META-INF/mods.toml'):
        if name in z.namelist():
            match = re.search(r'(?m)^\s*modId\s*=\s*[\"\']([^\"\']+)', z.read(name).decode())
            if match:
                return match[1]
    if 'fabric.mod.json' in z.namelist():
        return json.loads(z.read('fabric.mod.json')).get('id', fallback)
    return fallback


def scan(root=ROOT):
    config = json.loads((HERE / 'channelscan_channels.json').read_text())
    channels = config['通道']
    matchers = {c: set(s.get('方法', []) + s.get('类', []) + s.get('常量', [])) for c, s in channels.items()}
    class_pattern = re.compile('|'.join(re.escape(c) for spec in channels.values() for c in spec.get('类', [])))
    rows = {}
    item_index = defaultdict(set)
    inputs = {}
    source_hashes = {}
    dump = json.loads((root / 'tools/reports/costaudit/x4dump.json').read_text())
    item_ids = {r['id'] for r in dump['items']}

    def add(mod, channel, source, evidence, items=()):
        key = (mod, channel, source)
        row = rows.setdefault(key, {'模组': mod, '通道': channel, '来源': source,
                                   '域': channels[channel]['域'], '证据': set(), '物品': set()})
        row['证据'].update(evidence)
        row['物品'].update(items)
        for item in items:
            item_index[item].add(channel)

    def walk(z, origin, fallback):
        mod = jar_mod(z, fallback)
        for name in sorted(z.namelist()):
            if name.endswith('/'):
                continue
            if name.endswith('.jar'):
                with zipfile.ZipFile(io.BytesIO(z.read(name))) as child:
                    walk(child, origin + '!/' + name, mod)
                continue
            source = origin + '!/' + name
            if name.endswith('.class'):
                raw_class = z.read(name)
                source_hashes[source] = hashlib.sha256(raw_class).hexdigest()
                values = constants(raw_class)
                own_items = values & item_ids
                tokens = values | set(class_pattern.findall('\n'.join(values)))
                for channel, expected in matchers.items():
                    hit = tokens & expected
                    if hit:
                        add(mod, channel, source, sorted(hit), own_items)
            elif name.endswith('.json') and name.startswith('data/'):
                raw = z.read(name).decode('utf-8')
                source_hashes[source] = hashlib.sha256(raw.encode()).hexdigest()
                for channel, spec in channels.items():
                    hit = [p for p in spec.get('数据路径', []) if re.search(p, name)]
                    hit += [p for p in spec.get('数据内容', []) if re.search(p, raw)]
                    if hit:
                        ids = set(re.findall(r'[a-z0-9_.-]+:[a-z0-9_./-]+', raw)) & item_ids
                        add(mod, channel, source, hit, ids)

    for path in sorted((root / 'test-server/mods').glob('*.jar')):
        relative = path.relative_to(root).as_posix()
        inputs[relative] = hashlib.sha256(path.read_bytes()).hexdigest()
        with zipfile.ZipFile(path) as z:
            walk(z, relative, path.stem)
    for path in sorted((root / 'pack/kubejs').rglob('*')):
        if path.suffix not in ('.js', '.json'):
            continue
        raw = path.read_text()
        relative = path.relative_to(root).as_posix()
        inputs[relative] = hashlib.sha256(raw.encode()).hexdigest()
        for channel, spec in channels.items():
            occurrences = Counter()
            for line in raw.splitlines():
                if line.lstrip().startswith(('//', '/*', '*')):
                    continue
                hit = [p for p in spec.get('脚本', []) if re.search(p, line)]
                if path.suffix == '.json':
                    hit += [p for p in spec.get('数据路径', []) if re.search(p, relative)]
                    hit += [p for p in spec.get('数据内容', []) if re.search(p, line)]
                if hit:
                    digest = hashlib.sha256(line.strip().encode()).hexdigest()[:16]
                    # 内容指纹避免插入空行使整文件底账过期，变化行重新入账。
                    occurrences[digest] += 1
                    occurrence = occurrences[digest]
                    suffix = '' if occurrence == 1 else '~' + str(occurrence)
                    source = relative + '#' + digest + suffix
                    ids = set(re.findall(r'[a-z0-9_.-]+:[a-z0-9_./-]+', line)) & item_ids
                    add('liandong', channel, source, [line.strip()], ids)
    for item in dump['items']:
        if item.get('attrs'):
            add(item['id'].split(':')[0], '属性', item['id'],
                [json.dumps(item['attrs'], ensure_ascii=False, sort_keys=True)], [item['id']])
    result = []
    for key in sorted(rows):
        row = rows[key]
        row['证据'] = sorted(row['证据'])
        row['物品'] = sorted(row['物品'])
        row['源指纹'] = source_hashes.get(row['来源'], '')
        row['指纹'] = hashlib.sha256(json.dumps(row, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
        result.append(row)
    return {'说明': '常量池引用是静态候选，物品列仅收完整 ID 的直接引用及注册表属性，空列表示未能静态关联。',
            '输入': inputs, '通道条数': dict(Counter(r['通道'] for r in result)), '行': result,
            '物品通道': {k: sorted(v) for k, v in sorted(item_index.items())}}


def source_key(row):
    # jar 文件名会随版本改变，模组与 jar 内路径共同标识来源。
    source = row['来源'].split('!/')[-1]
    return row['模组'], row['通道'], source


def rule_match(rules, key):
    """最长前缀规则；精确行优先由调用方判断。"""
    best = None
    for row in rules:
        prefix = row['来源'][:-1]
        if key[2].startswith(prefix) and (best is None or len(prefix) > len(best[0])):
            best = (prefix, row)
    return best[1] if best else None


def check(report):
    """A、B 等域可共用一个底账文件：按文件归并域，取这些域命中行的并集比对。
    `来源` 以 * 结尾为规则行（前缀规则），只许结论 不需管/存量待核；精确行优先。"""
    errors = []
    warnings = []
    domain_files = json.loads((HERE / 'channelscan_channels.json').read_text())['底账']
    current = {domain: {} for domain in domain_files}
    for row in report['行']:
        key = source_key(row)
        for domain in row['域']:
            if domain in current:
                current[domain][key] = row
    files = {}
    for domain, filename in domain_files.items():
        files.setdefault(filename, set()).add(domain)
    for filename, domains in files.items():
        label = '/'.join(sorted(domains))
        path = HERE / filename
        if not path.exists():
            if 'C' in domains:
                errors.append('C 底账缺失 ' + filename)
            continue
        ledger = json.loads(path.read_text())['行']
        exact, exact_full, rules = {}, set(), []
        for row in ledger:
            conclusion = row.get('结论')
            if not row.get('理由') or not row.get('侧'):
                errors.append('底账结论缺失 ' + str((row.get('模组'), row.get('通道'), row.get('来源'))))
                continue
            if str(row.get('来源', '')).endswith('*'):
                if conclusion not in ('不需管', '存量待核'):
                    errors.append('规则行只许 不需管/存量待核 ' + str((row.get('模组'), row.get('通道'), row.get('来源'), conclusion)))
                rules.append(row)
                continue
            if conclusion not in ('正常', '疑似漏洞', '不需管', '存量待核'):
                errors.append('底账结论缺失 ' + str((row.get('模组'), row.get('通道'), row.get('来源'))))
            key = source_key(row)
            full = (row.get('模组'), row.get('通道'), row.get('来源'))
            if full in exact_full:
                errors.append('重复底账 ' + str(full))
            exact_full.add(full)
            # 同一类的多个 jar 拷贝（内嵌 jar）在来源去 jar 名后撞车，保留最后一行。
            exact[key] = row
        rules_by = {}
        for rule in rules:
            rules_by.setdefault((rule['模组'], rule['通道']), []).append(rule)
        merged = {}
        for domain in domains:
            merged.update(current[domain])
        used = set()
        for key, row in merged.items():
            if key in exact:
                if exact[key].get('指纹') != row['指纹']:
                    warnings.append(f'{label} 来源内容变化，需复核 {key}')
                continue
            rule = rule_match(rules_by.get((key[0], key[1]), ()), key)
            if rule is None:
                errors.append(f'{label} 未入账 {key}')
            else:
                used.add(id(rule))
        for key in exact.keys() - merged.keys():
            warnings.append(f'{label} 过期底账，需清理 {key}')
        for rule in rules:
            if id(rule) not in used:
                warnings.append(f'{label} 过期规则，未盖住任何当前行 '
                                f'{rule["模组"]}/{rule["通道"]}/{rule["来源"]}')
    report['提示'] = warnings
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scan-only', action='store_true')
    parser.add_argument('--root', type=Path, default=ROOT)
    args = parser.parse_args()
    report = scan(args.root)
    report['错误'] = [] if args.scan_only else check(report)
    output = args.root / 'tools/reports/v4/扫描结果.json'
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f"通道扫描 {len(report['行'])} 行，问题 {len(report['错误'])} 项")
    for warning in report.get('提示', []):
        print('  提示 ' + warning)
    for error in report['错误'][:12]:
        print('  ✗ ' + error)
    return int(bool(report['错误']))


if __name__ == '__main__':
    sys.exit(main())
