#!/usr/bin/env python3
"""文档按需索引：build / check / find 关键词 / read 路径 --section 标题。

只索引根入口与docs的人工文本，不扫描游戏、世界、运行日志或凭据。
索引仅含元数据；查询与阅读有输出上限。无第三方依赖，不访问网络。
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[2]
CATALOG = 'docs/索引/文件目录.json'
LIMITS = {
    'AGENTS.md': 6000, 'STATUS.md': 2500, 'README.md': 3000,
    'CLAUDE.md': 1000, 'docs/任务/README.md': 5000, 'docs/索引.md': 6500,
}
SUFFIXES = {'.md', '.txt', '.csv', '.tsv'}
AREAS = ('entry', 'rules', 'tasks', 'design', 'reference', 'review', 'history', 'derived')


def area(path):
    if path.startswith(('docs/历史/', 'docs/任务/底账/')) or path == 'docs/任务/历史任务板.md':
        return 'history'
    for prefix, label in [('docs/任务/', 'tasks'), ('docs/规则/', 'rules'),
                          ('docs/改造/', 'design'), ('docs/资料库/', 'reference'),
                          ('docs/项目管理/', 'derived'), ('docs/审阅/', 'review'),
                          ('docs/复审/', 'review'), ('docs/复核/', 'review')]:
        if path.startswith(prefix):
            return label
    return 'entry' if '/' not in path or path == 'docs/索引.md' else 'reference'


def headings(text):
    """只取真实ATX标题，不把代码围栏中的示例标题编入目录。"""
    found, fence = [], None
    lines = text.splitlines()
    for number, line in enumerate(lines, 1):
        marker = re.match(r'^\s{0,3}(`{3,}|~{3,})', line)
        if marker:
            token = marker[1]
            if fence is None:
                fence = token
            elif token[0] == fence[0] and len(token) >= len(fence):
                fence = None
            continue
        if fence:
            continue
        match = re.match(r'^(#{1,6})\s+(.+?)\s*#*\s*$', line)
        if match:
            found.append({'line': number, 'level': len(match[1]), 'title': match[2]})
    for i, heading in enumerate(found):
        heading['end'] = next((h['line'] - 1 for h in found[i + 1:]
                               if h['level'] <= heading['level']), len(lines))
    return found


def paths():
    selected = {ROOT / name for name in LIMITS}
    selected.add(ROOT / 'ACCEPTANCE.md')
    selected.update(p for p in (ROOT / 'docs').rglob('*') if p.suffix.lower() in SUFFIXES)
    return sorted(p for p in selected if p.is_file() and not p.is_symlink())


def document(path):
    payload = path.read_bytes()
    text = payload.decode('utf-8')
    relative = path.relative_to(ROOT).as_posix()
    sections = headings(text) if path.suffix == '.md' else []
    return {'path': relative, 'area': area(relative),
            'title': sections[0]['title'] if sections else path.stem,
            'bytes': len(payload), 'sha256': hashlib.sha256(payload).hexdigest(),
            'lines': len(text.splitlines()), 'headings': sections}


def snapshot():
    return {'schema': 1, 'generator_sha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
            'scope': '根入口与docs人工文本；仅路径/标题/章节/体积/指纹，不是正文或验收结论',
            'documents': [document(p) for p in paths()]}


def build():
    result = snapshot()
    target = ROOT / CATALOG
    # 紧凑JSON减少仓库体积；只能经find/read查询，不应直接载入对话。
    payload = json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n'
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.exists() or target.read_text() != payload:
        temporary = target.with_suffix('.json.tmp')
        temporary.write_text(payload, encoding='utf-8')
        temporary.replace(target)
    print('文档索引已更新：{}份，{}个标题；原文未改动。'.format(
        len(result['documents']), sum(len(d['headings']) for d in result['documents'])))


def load():
    path = ROOT / CATALOG
    if not path.is_file():
        raise ValueError('索引缺失，运行 python3 tools/scripts/docs_index.py build')
    value = json.loads(path.read_text())
    if value.get('schema') != 1 or not isinstance(value.get('documents'), list):
        raise ValueError('索引格式无效，请重建')
    return value


def plain_markdown(text):
    # 链接检查只看正文；命令示例里的 <场景>、示例链接不算实际引用。
    out, fence = [], None
    for line in text.splitlines():
        marker = re.match(r'^\s{0,3}(`{3,}|~{3,})', line)
        if marker:
            token = marker[1]
            if fence is None:
                fence = token
            elif token[0] == fence[0] and len(token) >= len(fence):
                fence = None
            continue
        if fence is None:
            out.append(re.sub(r'`[^`]*`', '', line))
    return '\n'.join(out)


def anchor(title):
    title = re.sub(r'\[([^]]+)\]\([^)]*\)', r'\1', title)
    title = re.sub(r'<[^>]*>', '', title).strip().lower()
    return re.sub(r'[^\w\-\s\u4e00-\u9fff]', '', title).replace(' ', '-')


def link_issues(path):
    result = []
    for match in re.finditer(r'!?\[[^\]]*\]\(([^)]+)\)', plain_markdown(path.read_text())):
        address = match[1].strip().strip('<>')
        parts = urlsplit(address)
        if parts.scheme or parts.netloc:
            continue
        target = (path.parent / unquote(parts.path)).resolve() if parts.path else path
        if not target.is_relative_to(ROOT):
            result.append(str(path.relative_to(ROOT)) + ' 链接越界：' + address)
            continue
        if not target.exists():
            result.append(str(path.relative_to(ROOT)) + ' 断链：' + address)
        elif parts.fragment and target.suffix == '.md':
            used, anchors = {}, set()
            for h in headings(target.read_text()):
                base = anchor(h['title'])
                count = used.get(base, 0)
                used[base] = count + 1
                anchors.add(base + ('-' + str(count) if count else ''))
            if unquote(parts.fragment) not in anchors:
                result.append(str(path.relative_to(ROOT)) + ' 章节不存在：' + address)
    return result


def check(brief=False):
    errors = []
    current = snapshot()
    try:
        stored = load()
        if stored != current:
            old = {d['path']: d for d in stored['documents']}
            now = {d['path']: d for d in current['documents']}
            changed = sorted(k for k in old.keys() | now.keys() if old.get(k) != now.get(k))
            errors.append('索引过期（{}份变化）：{}；请运行 docs_index.py build'.format(
                len(changed), '、'.join(changed[:3]) or '生成器变化'))
    except (ValueError, OSError) as error:
        errors.append(str(error))
    for relative, limit in LIMITS.items():
        path = ROOT / relative
        if not path.is_file():
            errors.append('缺少入口：' + relative)
        elif path.stat().st_size > limit:
            errors.append('{} 超限：{} > {}字节；外提详情/归档，勿提高阈值'.format(
                relative, path.stat().st_size, limit))
    live = {ROOT / p for p in LIMITS} | {ROOT / 'ACCEPTANCE.md', ROOT / 'docs/设计标准.md'}
    live.update((ROOT / 'docs/规则').glob('*.md'))
    live.update((ROOT / 'docs/任务/底账').glob('*.md'))
    for path in sorted(live):
        if path.is_file():
            errors.extend(link_issues(path))
    claude = ROOT / 'CLAUDE.md'
    if claude.is_file() and re.findall(r'^\s*@(.+?)\s*$', claude.read_text(), re.M) != ['AGENTS.md']:
        errors.append('CLAUDE.md 只能自动导入 @AGENTS.md')
    agents = ROOT / 'AGENTS.md'
    if agents.is_file():
        text = agents.read_text()
        if re.search(r'^##\s.*(?:最新.*补记|P[01].*补记|当前协调口径)', text, re.M):
            errors.append('AGENTS又叠加了日期/阶段补记；修改现行条目并归档旧文')
    board = ROOT / 'docs/任务/README.md'
    if board.is_file():
        rows = re.findall(r'^\|\s*\[[^]]+\]\([^)]+\.md\)\s*\|', board.read_text(), re.M)
        if len(rows) > 8:
            errors.append('当前任务板有{}张卡（上限8）；长期底账/完成项应移出'.format(len(rows)))
    size = sum((ROOT / p).stat().st_size for p in ('AGENTS.md', 'STATUS.md') if (ROOT / p).is_file())
    if errors:
        print('[文档] 需整理：{}项；启动入口{}字节'.format(len(errors), size))
        shown = errors[:3] if brief else errors
        for error in shown:
            print('  - ' + error)
        if brief and len(errors) > 3:
            print('  …其余请运行 docs_index.py check')
        return 1
    print('[文档] 通过：{}份已索引；启动入口{}字节；限额/当前链接/导入范围正常'.format(
        len(current['documents']), size))
    return 0


def find(query, selected_area=None, limit=12):
    catalog = load()
    if catalog != snapshot():
        print('注意：索引已过期，搜索可能遗漏新文件；先运行 docs_index.py build。')
    terms = query.casefold().split()
    scored = []
    for row in catalog['documents']:
        if selected_area and row['area'] != selected_area:
            continue
        name = (row['path'] + ' ' + row['title']).casefold()
        body = name + ' ' + ' '.join(h['title'].casefold() for h in row['headings'])
        if not all(term in body for term in terms):
            continue
        score = sum(5 if term in name else 1 for term in terms)
        score += 1 if row['area'] not in ('history', 'derived') else 0
        scored.append((-score, row['path'], row))
    scored.sort(key=lambda x: (x[0], x[1]))
    print('找到{}份，展示{}份（只查路径/标题/章节，不查正文）：'.format(len(scored), min(len(scored), limit)))
    for _, _, row in scored[:limit]:
        print('{} [{}] {}字节 — {}'.format(row['path'], row['area'], row['bytes'], row['title']))
        matches = [h for h in row['headings'] if any(t in h['title'].casefold() for t in terms)]
        for h in matches[:2]:
            print('  L{}–{} {}'.format(h['line'], h['end'], h['title']))
    if not scored:
        print('无标题命中；用 rg -n -C 3 限定任务/源码目录查正文。')


def read(relative, section=None, start=1, lines=60, show_headings=False):
    path = (ROOT / relative).resolve()
    allowed = {p.resolve() for p in paths()}
    if path not in allowed or not path.is_relative_to(ROOT):
        raise ValueError('只允许读取已纳入范围的根入口/docs文本')
    text = path.read_text()
    content, sections = text.splitlines(), headings(text)
    end = len(content)
    if show_headings:
        print('{}：{}个标题；本页最多{}条'.format(relative, len(sections), lines))
        selected = [h for h in sections if h['line'] >= start]
        for h in selected[:lines]:
            print('L{}–{} {} {}'.format(h['line'], h['end'], '#' * h['level'], h['title']))
        if len(selected) > lines:
            print('…续查：--headings --start {}'.format(selected[lines]['line']))
        return
    if section:
        exact = [h for h in sections if h['title'] == section]
        prefix = re.compile(r'^' + re.escape(section) + r'(?:[.、：]?\s|$)')
        matches = exact or [h for h in sections if prefix.search(h['title'])]
        if not matches:
            matches = [h for h in sections if section.casefold() in h['title'].casefold()]
        if len(matches) != 1:
            raise ValueError('章节匹配{}项；用 --headings 查完整标题，或 --start 行号'.format(len(matches)))
        start, end = max(start, matches[0]['line']), matches[0]['end']
    if start > end:
        raise ValueError('起始行超出文件/章节范围')
    stop = min(end, start + lines - 1)
    print('{} L{}–{} / {}行'.format(relative, start, stop, len(content)))
    for number in range(start, stop + 1):
        # 防止一行生成表/JSON将整个上下文挤满，同时明确未显示的字符。
        line = content[number - 1]
        if len(line) > 1200:
            line = line[:1200] + ' …[该行超1200字符，余下请定向查原文]'
        print('{}: {}'.format(number, line))
    if stop < end:
        print('…本段未完，续读 --start {}（章节末行{}）'.format(stop + 1, end))


def positive(value):
    number = int(value)
    if number <= 0:
        raise argparse.ArgumentTypeError('须为正整数')
    return number


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('build', help='重建元数据索引；只写生成目录')
    checking = commands.add_parser('check', help='只读检查体积、断链、导入与索引新鲜度')
    checking.add_argument('--brief', action='store_true')
    finding = commands.add_parser('find', help='按文件名/标题/章节找入口')
    finding.add_argument('query')
    finding.add_argument('--area', choices=AREAS)
    finding.add_argument('--limit', type=positive, default=12)
    reading = commands.add_parser('read', help='按节/行限量读取实际原文')
    reading.add_argument('path')
    reading.add_argument('--section')
    reading.add_argument('--headings', action='store_true')
    reading.add_argument('--start', type=positive, default=1)
    reading.add_argument('--lines', type=positive, default=60)
    args = parser.parse_args()
    try:
        if args.command == 'build':
            build()
        elif args.command == 'check':
            return check(args.brief)
        elif args.command == 'find':
            find(args.query, args.area, min(args.limit, 30))
        else:
            read(args.path, args.section, args.start, min(args.lines, 100), args.headings)
    except (OSError, ValueError) as error:
        print('文档工具：' + str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
