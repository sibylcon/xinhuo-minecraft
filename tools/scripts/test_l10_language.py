#!/usr/bin/env python3
"""L10反例：仅改内存中的生成输出，不改pack，不起服。"""
from copy import deepcopy
import json
from pathlib import Path
from l10_language import audit, generated, params, value_errors

ROOT = Path(__file__).resolve().parents[2]
output = generated(ROOT)
results = []


def negative(name, mutate, expected):
    bad = deepcopy(output)
    mutate(bad)
    errors = audit(ROOT, output=bad)['错误']
    passed = any(expected in error for error in errors)
    results.append({'项目': name, '通过': passed, '检出': [e for e in errors if expected in e]})


negative('冷汗每秒提示丢参数',
         lambda d: d['cold_sweat:lang/zh_cn.json'].update({'tooltip.cold_sweat.per_second': '/秒'}),
         'tooltip.cold_sweat.per_second@cold_sweat：格式参数')
negative('技能提示重复使用同一参数',
         lambda d: d['puffish_skills:lang/zh_cn.json'].update({'command.puffish_skills.category.open.success.single': '为%1$s打开%1$s专精'}),
         'category.open.success.single@puffish_skills：格式参数')
negative('淬炼键存在但未生成',
         lambda d: d['liandong:lang/zh_cn.json'].pop('enchantment.liandong.quench_weapon'),
         'enchantment.liandong.quench_weapon：未进入正确')
negative('遗漏社区包跨命名空间覆盖',
         lambda d: d.pop('toughasnails:lang/zh_cn.json'),
         'item.minecraft.potion.effect.ice_resistance：跨命名空间')
negative('本轮修订没有进入生成包',
         lambda d: d['enhancedcelestials:lang/zh_cn.json'].pop('enhancedcelestials.commands.disabled'),
         'enhancedcelestials.commands.disabled：本轮修订未生成')
results.append({'项目': '显式参数编号允许调整语序',
                '通过': params('Removed %s from %d') == params('已从%2$d移除%1$s')})
results.append({'项目': '中文和必要温标保留',
                '通过': not value_errors('温度', '°C', '°C') and bool(value_errors('名称', 'Settings', 'HUD设置'))})
report = {'通过': all(row['通过'] for row in results), '结果': results, '范围': '内存负例；源文件未污染。'}
out = ROOT / 'tools/reports/l10/反例.json'
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print('L10反例：%d/%d通过' % (sum(row['通过'] for row in results), len(results)))
raise SystemExit(0 if report['通过'] else 1)
