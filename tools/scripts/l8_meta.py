#!/usr/bin/env python3
"""L8 模组简介：按普查补缺键；默认只校验，--apply 才按键追加。"""
import json
import re
import sys
from pathlib import Path

import verify_lang as v

ROOT = Path(v.ROOT)
SOURCE = ROOT / 'tools/reports/lang/l8/L8-meta.json'
TARGET = ROOT / 'pack/kubejs/assets/liandong/lang/zh_cn.json'
PREFIX = 'fml.menu.mods.info.description.'
NAME_PREFIX = 'modmenu.nameTranslation.'
NAME_SOURCE = ROOT / 'tools/reports/lang/l8/L8-modnames.json'


def metadata_rows(census):
    rows = {}
    for entry in census['non_language']['mod_metadata']:
        if entry.get('batch') != 'L8-meta' or not entry['description']:
            continue
        key = PREFIX + entry['modid']
        if key in rows and rows[key]['description'] != entry['description']:
            raise ValueError('重复简介内容不一致：' + key)
        rows[key] = entry
    return rows


def check(apply=False, quiet=False):
    census = v.load_json(v.CENSUS_PATH)
    rows = metadata_rows(census)
    existing = v.existing_zh_index()
    expected = set(rows) - set(existing)
    source = v.load_json(str(SOURCE))
    target = v.load_json(str(TARGET))
    errors = []
    name_ids = {e['modid'] for e in census['non_language']['mod_metadata']} | {'minecraft'}
    name_keys = {NAME_PREFIX + modid for modid in name_ids} - set(existing)
    names = v.load_json(str(NAME_SOURCE))
    if set(names) != name_keys:
        errors.append('玉石名称键集合不符')
    for key, value in names.items():
        if not isinstance(value, str) or not v.CJK.search(value) or v.latin_left(value):
            errors.append(key + '：名称须为中文')
        if key in target and target[key] != value:
            errors.append(key + '：目标已有不同名称，拒绝覆盖')
        elif not apply and target.get(key) != value:
            errors.append(key + '：pack 名称与译文源不一致')
    if not apply and {k for k in target if k.startswith(NAME_PREFIX)} != name_keys:
        errors.append('pack 玉石名称集合不符')
    if set(source) != expected:
        errors.append(f'简介键集合不符：缺 {sorted(expected-set(source))}，多 {sorted(set(source)-expected)}')
    for key, value in source.items():
        if key not in expected:
            continue
        src = rows[key]['description']
        v.l8_check_value({'key': key, 'en_us': src}, value, errors, {})
        if re.findall(r'https?://\S+', src) != re.findall(r'https?://\S+', value):
            errors.append(key + '：链接发生变化')
        if apply:
            if key in target and target[key] != value:
                errors.append(key + '：目标已有不同译文，拒绝覆盖')
        elif target.get(key) != value:
            errors.append(key + '：pack 与译文源不一致')
    placed = {k for k in target if k.startswith(PREFIX)}
    if not apply and placed != expected:
        errors.append('pack 简介集合与本批不一致')
    # 检查其他静态命名空间没有复制本批键（原有苹果皮 C 类覆盖另由 l8 校验）。
    for ns, values in v.l8_static_files().items():
        if ns != 'liandong' and set(values) & (expected | name_keys):
            errors.append(ns + '：本批简介在其他静态命名空间重复')
    if apply and not errors:
        target.update(source)
        target.update(names)
        TARGET.write_text(json.dumps(target, ensure_ascii=False, indent=2) + '\n')
    report = {
        '原始记录': sum(bool(e['description']) for e in census['non_language']['mod_metadata']),
        '唯一简介键': len(rows), '新增键': len(expected),
        '沿用现有键': {k: existing[k] for k in sorted(set(rows) & set(existing))},
        '逐条对应': [{'jar': e['jar'], 'path': e['path'], 'key': PREFIX+e['modid'],
                     '处理': '补缺键' if PREFIX+e['modid'] in expected else '沿用现有语言资源'}
                    for e in census['non_language']['mod_metadata'] if e['description']],
        '玉石名称': {'目标键': len(name_ids), '新增': len(name_keys),
                    '沿用': {NAME_PREFIX+i: existing[NAME_PREFIX+i] for i in sorted(name_ids) if NAME_PREFIX+i in existing}},
        '问题': errors,
    }
    if not quiet:
        print(f"[L8-meta] 原始138条 / 唯一{len(rows)}键 / 新增{len(expected)}键 / 沿用{len(rows)-len(expected)}键 / 错误{len(errors)}")
        for error in errors:
            print('  错误 ' + error)
    return errors, report


if __name__ == '__main__':
    errors, report = check(apply='--apply' in sys.argv)
    if '--report' in sys.argv:
        (ROOT/'tools/reports/lang/l8/meta-check.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n')
    sys.exit(bool(errors))
