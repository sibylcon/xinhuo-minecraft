#!/usr/bin/env python3
"""L10 当前内容汉化检查：静态资源与真实生成脚本的离线输出，不代表端测。"""
import io
import json
from pathlib import Path
import re
import subprocess
from collections import Counter
import zipfile

ROOT = Path(__file__).resolve().parents[2]
TARGETS = ('ColdSweat-', 'Corgilib-', 'Data_Anchor-', 'Enhanced-Celestials-', 'puffish_skills-')
LANG = re.compile(r'^assets/([^/]+)/lang/(en_us|zh_cn)\.json$')
CJK = re.compile(r'[\u3400-\u9fff]')
PARAM = re.compile(r'%(?:(\d+)\$)?([-#+ 0,(]*\d*(?:\.\d+)?[a-zA-Z%])')


def params(value):
    """显式序号可调整语序，但不能丢失/重复参数；颜色与换行是显示设计。"""
    index, out = 0, []
    for match in PARAM.finditer(value):
        spec = match[2]
        if spec == '%': continue
        if match[1]: pos = int(match[1])
        else:
            index += 1
            pos = index
        out.append((pos, spec))
    return Counter(out)


def value_errors(key, source, value):
    errors = []
    if not isinstance(value, str) or (source.strip() and not value.strip()):
        return [key + '：缺译文或非字符串']
    if params(source) != params(value): errors.append(key + '：格式参数丢失、重复或类型改变')
    # 摄氏/华氏符号为温标，F3为实际按键；无英文的图标/纯参数无需强制加字。
    remainder = PARAM.sub('', value)
    # 按键名和操作系统名玩家就是这么叫的，不硬译。
    remainder = re.sub(r'§.|°[CF]|(?<![A-Za-z0-9])(Ctrl[+＋]F|F3|Ctrl|Shift|Alt|Windows|macOS)(?![A-Za-z0-9])', '', remainder)
    if re.search(r'[A-Za-z]', remainder): errors.append(key + '：残留英文 ' + remainder[:100])
    if re.search(r'[A-Za-z]{2,}', PARAM.sub('', source)) and not CJK.search(value):
        if value not in ('°F', '°C'): errors.append(key + '：缺少中文')
    return errors


def generated(root):
    # 直接执行产品脚本；替身仅实现本脚本用到的KubeJS读取/写资源接口。
    code = r'''
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = process.argv[1], result = {};
vm.runInNewContext(fs.readFileSync(path.join(root, 'pack/kubejs/client_scripts/00_resource_overrides.js'), 'utf8'), {
 JsonIO: {read: p => JSON.parse(fs.readFileSync(path.join(root, 'pack', p), 'utf8'))},
 ClientEvents: {generateAssets: (stage, fn) => {
  if (stage !== 'last') throw Error('资源生成阶段应为last');
  fn({json: (id, value) => { result[id] = value; }});
 }}
});
process.stdout.write(JSON.stringify(result));
'''
    proc = subprocess.run(['node', '-e', code, str(root)], capture_output=True, text=True, timeout=20)
    if proc.returncode: raise ValueError('资源生成脚本离线执行失败：' + proc.stderr[:1200])
    return json.loads(proc.stdout)


def audit(root=ROOT, output=None):
    root = Path(root)
    tables, english, rows, errors = {}, {}, [], []
    def merge(ns, data): tables.setdefault(ns, {}).update(data)
    # 普通KubeJS资源优先级低于内置资源；最终生成包才做最高优先级覆盖。
    for p in sorted((root / 'pack/kubejs/assets').glob('*/lang/zh_cn.json')):
        merge(p.parents[1].name, json.loads(p.read_text()))
    # 自有进度也会引用既有模组的中文，不把“未读取”误报成缺键。
    for jar in sorted((root / 'test-server/mods').glob('*.jar')):
        with zipfile.ZipFile(jar) as z:
            for name in z.namelist():
                m = LANG.fullmatch(name)
                if m and m[2] == 'zh_cn': merge(m[1], json.loads(z.read(name)))
    for prefix in TARGETS:
        jars = list((root / 'test-server/mods').glob(prefix + '*.jar'))
        if len(jars) != 1:
            errors.append(prefix + '：应有且仅有一个当前jar'); continue
        jar, count = jars[0], 0
        with zipfile.ZipFile(jar) as z:
            for name in z.namelist():
                m = LANG.fullmatch(name)
                if not m: continue
                data = json.loads(z.read(name))
                if m[2] == 'en_us':
                    english.update({k: (m[1], v) for k, v in data.items()})
                    count += len(data)
                else: merge(m[1], data)
        rows.append({'jar': jar.name, '英文键数': count})
    communities = list((root / 'tools/client-test/resourcepacks').glob('Minecraft-Mod-Language-Modpack-Converted-*.zip'))
    if len(communities) != 1: raise ValueError('社区语言包数量不为1')
    with zipfile.ZipFile(communities[0]) as z:
        for name in z.namelist():
            m = LANG.fullmatch(name)
            if m and m[2] == 'zh_cn': merge(m[1], json.loads(z.read(name)))
    output = generated(root) if output is None else output
    for ident, data in output.items():
        if ident.endswith(':lang/zh_cn.json'): merge(ident.split(':')[0], data)
    for key, (ns, source) in sorted(english.items()):
        candidates = [(n, t[key]) for n, t in tables.items() if key in t]
        if not candidates:
            errors.append(key + '：没有中文键'); continue
        # 同键跨命名空间顺序不可依赖，每个生效候选都须有效且值相同。
        if len({v for _, v in candidates}) > 1: errors.append(key + '：跨命名空间译文冲突')
        for n, value in candidates: errors.extend(value_errors(key + '@' + n, source, value))
    flat = {k: v for t in tables.values() for k, v in t.items()}
    visible = []
    def walk(obj, path):
        if isinstance(obj, dict):
            for k, v in obj.items():
                if k == 'translate':
                    if not isinstance(v, str) or not CJK.search(flat.get(v, '')):
                        errors.append(str(path.relative_to(root)) + '：缺少中文引用 ' + str(v))
                elif k in ('title', 'description', 'text') and isinstance(v, str):
                    visible.append(v)
                    if re.search('[A-Za-z]', v): errors.append(str(path.relative_to(root)) + '：显示文字含英文 ' + v[:80])
                walk(v, path)
        elif isinstance(obj, list):
            for v in obj: walk(v, path)
    for p in (root / 'pack/kubejs/data').rglob('*.json'): walk(json.loads(p.read_text()), p)
    aliases = json.loads((root / 'pack/kubejs/assets/liandong/lang/zh_cn.json').read_text())
    for key, value in aliases.items():
        prefix = key.split('.')[0]
        ns = prefix if prefix in ('modmenu', 'fml', 'liandong') else key.split('.')[1]
        if output.get(ns + ':lang/zh_cn.json', {}).get(key) != value:
            errors.append(key + '：未进入正确的最高优先级生成表')
    for mod in ('cold_sweat', 'enhancedcelestials', 'corgilib', 'dataanchor', 'puffish_skills'):
        for key in ('modmenu.nameTranslation.' + mod, 'fml.menu.mods.info.description.' + mod):
            if not CJK.search(aliases.get(key, '')): errors.append(key + '：缺中文名/简介')
    # 所有本轮修订必须真的被产品脚本生成，防止文件存在但没有加载。
    for ns, data in json.loads((root / 'pack/kubejs/assets/liandong/l10_lang.json').read_text()).items():
        for key, value in data.items():
            if key not in english: errors.append(key + '：本轮覆盖键不属于目标jar')
            if output.get(ns + ':lang/zh_cn.json', {}).get(key) != value: errors.append(key + '：本轮修订未生成')
    # L12：键须真在某个模组 jar（含内嵌 jar）的 en_us 里，参数不丢不重，且被产品脚本生成。
    upstream = {}
    def scan(z):
        for name in z.namelist():
            m = LANG.fullmatch(name)
            if m and m[2] == 'en_us':
                try: upstream.update(json.loads(z.read(name).decode('utf-8-sig')))
                except ValueError: pass
            elif name.startswith('META-INF/jarjar/') and name.endswith('.jar'):
                with zipfile.ZipFile(io.BytesIO(z.read(name))) as inner: scan(inner)
    for jar in sorted(set((root / 'test-server/mods').glob('*.jar')) | set((root / 'tools/client-test/mods').glob('*.jar'))):
        with zipfile.ZipFile(jar) as z: scan(z)
    for ns, data in json.loads((root / 'pack/kubejs/assets/liandong/l12_lang.json').read_text()).items():
        for key, value in data.items():
            if key not in upstream: errors.append(key + '：L12 键不在任何模组英文表里'); continue
            errors.extend(value_errors(key + '@L12', upstream[key], value))
            if output.get(ns + ':lang/zh_cn.json', {}).get(key) != value: errors.append(key + '：L12 修订未生成')
    return {'通过': not errors, '模组': rows, '上游语言键': len(english), '自有显示文字': len(visible),
            '生成语言表': sum(k.endswith(':lang/zh_cn.json') for k in output),
            '错误': sorted(set(errors)), '边界': '静级：离线执行资源生成脚本；实际客户端加载/界面/硬编码文字未测。'}


if __name__ == '__main__':
    report = audit()
    out = ROOT / 'tools/reports/l10/语言检查.json'
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print('L10语言检查：%s；%d键；%d项问题' % ('通过' if report['通过'] else '未通过', report['上游语言键'], len(report['错误'])))
    for error in report['错误'][:30]: print('  ' + error)
    raise SystemExit(0 if report['通过'] else 1)
