#!/usr/bin/env python3
"""M2 只读更新巡查；Python 3.9+，不安装依赖、不下载 jar、不改 pack/ops。

默认报告目录遵循本轮任务授权，为 tools/reports/ai/M2/。
关键词只作初筛；人工结论可写入该目录的 复核.json，结构见 --help。
缺少关键证据时仍生成报告，但返回 2；同日复跑复用原响应，--refresh 重查。
"""
import argparse
import collections
import datetime as dt
import hashlib
import json
import pathlib
import re
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[2]
MAVEN = 'https://maven.neoforged.net/releases/net/neoforged/neoforge/'
API = 'https://api.modrinth.com/v2'
SCHEMA = 1
# 7.12 已有例外只提示，不自动授权升 beta；每次仍需另卡复测。
BETA_EXCEPTIONS = {'serene-seasons', 'glitchcore', 'pufferfishs-skills',
                   'playeranimator', 'the-undergarden'}
FIX = re.compile(r'crash|security|vulnerab|\bCVE-\d|dupli(?:cat|cation)|\bdupe\b|exploit|崩溃|安全漏洞|刷物品', re.I)
RISK = re.compile(r'breaking|(?:remov\w*|renam\w*|chang\w*).{0,70}(?:\bIDs?\b|registry|recipe|save|format)|'
                  r'migrat|world.{0,30}(?:incompat|corrupt)|data.?loss|不兼容|存档格式|物品.?ID|配方变更', re.I)


def scalar_fields(path, wanted):
    """只读所需 TOML 标量；兼容系统 Python 3.9，不把未知语法静默当成空值。"""
    section, result = '', {}
    for number, raw in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith('#'):
            continue
        if line.startswith('['):
            section = line.split('#', 1)[0].strip().strip('[]')
            continue
        match = re.match(r'([\w-]+)\s*=\s*(.*)', line)
        if not match:
            continue
        key, value = match.groups()
        full = section + '.' + key if section else key
        if full not in wanted:
            continue
        # 所需字段目前仅字符串/整数；双引号按 JSON 同义转义解析。
        if value.startswith('"'):
            parsed, end = json.JSONDecoder().raw_decode(value)
            if value[end:].strip() and not value[end:].lstrip().startswith('#'):
                raise ValueError('%s:%s：不支持的标量语法' % (path, number))
        elif value.startswith("'"):
            match = re.fullmatch(r"'([^']*)'\s*(?:#.*)?", value)
            if not match:
                raise ValueError('%s:%s：不支持的字符串语法' % (path, number))
            parsed = match.group(1)
        elif re.fullmatch(r'\d+\s*(?:#.*)?', value):
            parsed = int(value.split('#', 1)[0])
        else:
            raise ValueError('%s:%s：不支持的标量语法' % (path, number))
        if full in result:
            raise ValueError('%s：重复字段 %s' % (path, full))
        result[full] = parsed
    return result


def inventory(root):
    wanted = {'name', 'filename', 'side', 'update.modrinth.mod-id',
              'update.modrinth.version', 'update.curseforge.project-id',
              'update.curseforge.file-id'}
    rows = []
    for path in sorted((root / 'pack/mods').glob('*.pw.toml')):
        data = scalar_fields(path, wanted)
        for key in ('name', 'filename', 'side'):
            if key not in data:
                raise ValueError('%s：缺少 %s' % (path, key))
        source = ('modrinth' if 'update.modrinth.mod-id' in data else
                  'curseforge' if 'update.curseforge.project-id' in data else '未知')
        prefix = 'update.' + source + '.'
        rows.append(dict(path=str(path.relative_to(root)), name=data['name'],
                         filename=data['filename'], side=data['side'], source=source,
                         project=str(data.get(prefix + ('mod-id' if source == 'modrinth' else 'project-id'), '')),
                         current_id=str(data.get(prefix + ('version' if source == 'modrinth' else 'file-id'), '')),
                         key=path.name.removesuffix('.pw.toml')))
    if not rows:
        raise ValueError('没有找到模组元数据')
    return rows


def snapshot(root):
    """覆盖 pack/ops 全部普通文件，含未跟踪文件；缺失目录也作为证据保存。"""
    result = {}
    for directory in ('pack', 'ops'):
        base = root / directory
        if not base.exists():
            result[directory + '/'] = '目录不存在'
        for path in sorted(base.rglob('*')):
            if path.is_symlink():
                result[str(path.relative_to(root))] = '链接:' + str(path.readlink())
            elif path.is_file():
                result[str(path.relative_to(root))] = hashlib.sha256(path.read_bytes()).hexdigest()
    return result


class Fetcher:
    def __init__(self, responses, offline=False, interval=0.4):
        self.responses, self.offline, self.interval = responses, offline, interval
        self.last = 0
        self.failed_hosts = {}

    def get(self, url):
        if url in self.responses:
            entry = self.responses[url]
            if entry.get('error'):
                raise ValueError(entry['error'])
            return entry['body']
        if self.offline:
            raise ValueError('未验证：离线缓存没有此响应')
        host = urllib.parse.urlsplit(url).hostname
        if host in self.failed_hosts:
            error = '未验证：同域名已解析失败；' + self.failed_hosts[host]
            self.responses[url] = {'url': url, 'error': error, 'skipped': True}
            raise ValueError(error)
        time.sleep(max(0, self.interval - (time.monotonic() - self.last)))
        self.last = time.monotonic()
        entry = {'url': url, 'checked_at': dt.datetime.now(dt.timezone.utc).isoformat()}
        try:
            request = urllib.request.Request(url, headers={'User-Agent': 'Xinhuo-M2/1.0 (read-only maintenance)'})
            with urllib.request.urlopen(request, timeout=15) as response:
                # 版本列表可能较大；限制内存且不获取任何二进制模组。
                raw = response.read(16 * 1024 * 1024 + 1)
                if len(raw) > 16 * 1024 * 1024:
                    raise ValueError('响应超过 16 MiB，未验证')
                body = raw.decode('utf-8')
            entry.update(body=body, sha256=hashlib.sha256(raw).hexdigest())
        except (OSError, ValueError) as exc:
            entry['error'] = '%s：%s' % (type(exc).__name__, exc)
            if isinstance(getattr(exc, 'reason', None), socket.gaierror):
                self.failed_hosts[host] = entry['error']
        self.responses[url] = entry
        if entry.get('error'):
            raise ValueError(entry['error'])
        return entry['body']


def published(version):
    return dt.datetime.fromisoformat(version['date_published'].replace('Z', '+00:00'))


def channel(version):
    text = str(version.get('version_number', '')) + ' ' + str(version.get('name', ''))
    return ('测试版' if version.get('version_type') in ('beta', 'alpha') or
            re.search(r'(?i)(?:\balpha\b|\bbeta\b|(?:^|[.\-+_ ])rc[.\-\d])', text)
            else '正式版' if version.get('version_type') == 'release' else '未验证')


def signals(text):
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    return {'fix': [line for line in lines if FIX.search(line)],
            'risk': [line for line in lines if RISK.search(line)]}


def analyse_versions(versions, row, minecraft):
    if not isinstance(versions, list):
        raise ValueError('API 响应不是版本列表')
    compatible = [v for v in versions if minecraft in v.get('game_versions', [])
                  and 'neoforge' in v.get('loaders', []) and v.get('project_id') == row['project']
                  and v.get('status', 'listed') == 'listed']
    compatible.sort(key=published, reverse=True)
    current = next((v for v in compatible if v.get('id') == row['current_id']), None)
    if not current:
        return {'recommendation': '未验证', 'reason': '当前版本 ID 不在兼容版本列表，不能推算升级区间'}
    newer = [v for v in compatible if published(v) > published(current)]
    stable = [v for v in newer if channel(v) == '正式版']
    latest = compatible[0]
    result = dict(current_version=current['version_number'], latest=latest['version_number'],
                  latest_id=latest['id'], latest_channel=channel(latest),
                  prereleases=[v['id'] for v in newer if channel(v) != '正式版'],
                  beta_exception=row['key'] in BETA_EXCEPTIONS)
    if not newer:
        result.update(recommendation='无更新', reason='官方兼容列表没有发布日期更新的版本')
        return result
    if not stable:
        result.update(recommendation='测试版不升', reason='只有 beta/alpha/RC；7.12 既有例外也需另卡复测')
        return result
    candidate = stable[0]
    # 必须审阅整个升级区间，不能只看最新补丁而漏掉中间版本的迁移。
    interval = [v for v in newer if published(v) <= published(candidate)]
    logs = [{'id': v['id'], 'version': v['version_number'], 'channel': channel(v),
             'url': 'https://modrinth.com/mod/%s/version/%s' % (row['project'], v['id']),
             'changelog_url': v.get('changelog_url'), 'changelog': v.get('changelog') or '',
             'signals': signals(v.get('changelog') or '')} for v in interval]
    risk = any(v['signals']['risk'] for v in logs)
    fix = any(v['signals']['fix'] for v in logs)
    missing = any(not v['changelog'].strip() for v in logs)
    result.update(candidate=candidate['version_number'], candidate_id=candidate['id'],
                  dependencies=candidate.get('dependencies', []), logs=logs,
                  compatibility='未验证：需核附属模组依赖、配方/ID/存档及完整变更日志')
    if risk:
        result.update(recommendation='禁止候选（待人工复核）', reason='升级区间出现兼容性风险词；优先于崩溃修复')
    elif missing:
        result.update(recommendation='未验证', reason='升级区间缺少变更日志；外链须另行读取')
    elif fix:
        result.update(recommendation='建议候选（待人工复核）', reason='升级区间包含安全/崩溃/刷物品关键词，不代表已确认适用')
    else:
        result.update(recommendation='观望', reason='初筛未见紧急修复，人工判读未完成')
    return result


def references(root, modids):
    result = {}
    for directory in ('pack/kubejs', 'pack/config/ftbquests'):
        base = root / directory
        hits = []
        if base.exists():
            for path in sorted(base.rglob('*')):
                if not path.is_file():
                    continue
                try:
                    lines = path.read_text(encoding='utf-8').splitlines()
                except (UnicodeError, OSError):
                    continue
                for i, line in enumerate(lines, 1):
                    if any(modid + ':' in line for modid in modids):
                        hits.append('%s:%s' % (path.relative_to(root), i))
        result[directory] = {'exists': base.exists(), 'line_count': len(hits), 'lines': hits}
    return result


def apply_review(row, review, root):
    """复核文件属执行者判读证据，不允许把自动关键词直接当作最终建议。"""
    if not review:
        return
    if review.get('candidate_id') != row.get('candidate_id') or not row.get('candidate_id'):
        row['review_error'] = '复核候选 ID 不匹配，未采用'
        return
    if not all(review.get(key) for key in ('reason', 'sources', 'modids', 'modid_evidence')):
        row['review_error'] = '复核缺少理由/来源/模组 ID 证据，未采用'
        return
    verdict = review.get('verdict')
    if verdict not in ('建议升', '禁止', '观望'):
        row['review_error'] = '复核结论无效，未采用'
        return
    if verdict == '建议升' and (review.get('compatibility_checked') is not True or
                              row['recommendation'] == '未验证'):
        row['review_error'] = '兼容性或升级区间日志未核全，不采用建议升'
        return
    modids = review['modids']
    if not isinstance(modids, list) or not all(re.fullmatch(r'[a-z][a-z0-9_]*', m) for m in modids):
        row['review_error'] = 'modids 必须是已核实的命名空间列表'
        return
    row.update(recommendation=verdict, reason=review['reason'], review=review, modids=modids,
               references=references(root, modids))


def loader_scan(root, fetcher, minecraft):
    versions = scalar_fields(root / 'pack/pack.toml', {'versions.neoforge'})
    current = versions.get('versions.neoforge')
    result = dict(current=current, server_env='未验证：文件不存在', latest='未验证',
                  recommendation='未验证', metadata_url=MAVEN + 'maven-metadata.xml')
    env = root / 'ops/files/opt/minecraft/config/server.env'
    if env.exists():
        # 不把 env 其他内容或凭据写入报告，绝不 source/执行。
        values = re.findall(r'^\s*(?:export\s+)?NEOFORGE_VERSION\s*=\s*[\"\']?([\w.\-]+)[\"\']?\s*(?:#.*)?$', env.read_text(), re.M)
        if len(values) == 1:
            result.update(server_version=values[0], server_env='一致' if values[0] == current else '不一致')
        else:
            result['server_env'] = '未验证：NEOFORGE_VERSION 缺失或重复'
    if minecraft != '1.21.1' or not current or not re.fullmatch(r'21\.1\.\d+', current):
        result['error'] = '未验证：当前版本不在本卡固定的 MC 1.21.1 / NeoForge 21.1.* 范围'
        return result
    try:
        xml = ET.fromstring(fetcher.get(result['metadata_url']))
        candidates = sorted({v.text for v in xml.findall('./versioning/versions/version')
                             if re.fullmatch(r'21\.1\.\d+', v.text or '')}, key=lambda s: int(s.rsplit('.', 1)[1]))
        if not candidates:
            raise ValueError('Maven 元数据没有 21.1.* 正式版')
        latest = candidates[-1]
        result.update(latest=latest, newer=[v for v in candidates if int(v.rsplit('.', 1)[1]) > int(current.rsplit('.', 1)[1])])
        logs = []
        for version in result['newer']:
            url = MAVEN + version + '/neoforge-' + version + '-changelog.txt'
            try:
                body = fetcher.get(url)
                # 官方文件可能累计含旧版，保留全文供人工按版本边界判读，不把旧修复归到新版。
                logs.append(dict(version=version, url=url, changelog=body,
                                 review='未验证：需按版本标题截取当前版之后的条目'))
            except ValueError as exc:
                logs.append(dict(version=version, url=url, error=str(exc)))
        result['logs'] = logs
        result['recommendation'] = '观望（新版本日志待人工复核）' if result['newer'] else '无更新'
        result['release_requirements'] = '升加载器须另开 D 卡：validator 约束、pack.toml 与 server.env 同步，并按更新流程验证'
    except (ValueError, ET.ParseError) as exc:
        result['error'] = str(exc)
    return result


def apply_loader_review(loader, review):
    """加载器人工记录必须精确覆盖本次升级区间，且不能替代缺失的官方响应。"""
    if not review or not loader.get('newer') or loader.get('error'):
        return
    if (review.get('current') != loader['current'] or review.get('latest') != loader['latest'] or
            review.get('reviewed_versions') != loader['newer'] or
            not review.get('reason') or not review.get('sources') or
            any(log.get('error') for log in loader.get('logs', [])) or
            review.get('verdict') not in ('建议升', '禁止', '观望')):
        loader['review_error'] = '未验证：加载器复核缺证据或未覆盖本次升级区间'
        return
    loader.update(review=review, recommendation=review['verdict'])


def md_cell(value):
    return str(value).replace('|', '\\|').replace('\n', ' ')


def render(report):
    loader = report['loader']
    lines = ['# M2 模组更新巡查 · ' + report['date'], '',
             '来源：Codex 静态巡查与官方响应；关键词初筛不是人工兼容性结论。', '',
             '**巡查状态：%s；证据等级：静；端/对/机/人/久未测。**' % report['state'], '',
             '## 加载器', '', '| 当前 pack | server.env | 最新 21.1.x（Maven） | 关键修复与建议 |',
             '|---|---|---|---|', '| %s | %s | %s | %s |' % tuple(md_cell(v) for v in
              (loader['current'], loader['server_env'], loader['latest'], loader.get('error') or
               (loader['recommendation'] + '；' + loader.get('review', {}).get('reason', '关键修复未验证')))), '',
             '官方元数据：[%s](%s)。' % ('Maven', loader['metadata_url']), '',
             '升级须另开 D 卡，同步 validator 约束、pack.toml、server.env，并走备份与发布流程。', '',
             '## 模组', '', '| 模组 | 当前文件 | 最新兼容版 / 正式候选 | 判定 | 侧别 / 客户端是否要换 | 理由 |',
             '|---|---|---|---|---|---|']
    supplement = report.get('supplemental_evidence', {}).get('loader', {})
    if supplement:
        insert_at = lines.index('## 模组')
        lines[insert_at:insert_at] = ['网页补查：[%s](%s) 在官方 Maven 目录中可见；%s' %
                                    (supplement['observed_version'], supplement['version_directory_url'],
                                     supplement['observation']), '',
                                    '补查不能替代元数据 XML、升级区间变更日志与 server.env；证据详见同目录 `补充核查.json`。', '']
    for row in report['mods']:
        client = {'client': '客户端要换', 'both': '双端要换', 'server': '仅服务端'}.get(row['side'], '未验证')
        lines.append('| %s | %s | %s | %s | %s | %s |' % tuple(md_cell(v) for v in
                     (row['name'], row['filename'], row.get('latest', '未验证') + ' / ' + row.get('candidate', '—'),
                      row['recommendation'], row['side'] + '；' + client, row.get('reason', row.get('error', '未验证')))))
    lines += ['', '## 影响面与人工复核', '',
              '只有提供真实 modid 和来源证据后才统计引用；项目 ID、slug、文件名均不当作 modid。引用为命中行数，JSON 保留文件与行号；零命中不代表兼容。', '']
    for row in report['mods']:
        if row.get('references'):
            counts = '；'.join('%s：%s 行' % (k, v['line_count']) for k, v in row['references'].items())
            lines.append('- %s：%s；%s。' % (row['name'], ', '.join(row['modids']), counts))
        if row.get('logs'):
            lines.append('- %s：升级区间 %s 份日志，原文/API 来源、风险词、候选依赖见 JSON；人工结论：%s。' %
                         (row['name'], len(row['logs']), row.get('review', {}).get('reason', '未验证')))
    lines += ['', '## 结论与缺口', '', report['conclusion'], '']
    lines += ['- ' + gap for gap in report['gaps']]
    lines += ['', 'pack/ops 扫描前后哈希：%s。' % ('一致' if report['unchanged'] else '不一致，必须停止'),
              '本轮不更新任务板、不建 D 卡；开卡与最终验收交总监。',
              '下次例行巡查：%s；未验证项需在此前补齐。' % report['next_scan'], '']
    return '\n'.join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__, epilog='复核.json：{"模组元数据文件名（去掉 .pw.toml）": {"candidate_id": "版本ID", "verdict": "建议升/禁止/观望", "reason": "人工理由", "sources": ["官方URL"], "modids": ["真实命名空间"], "modid_evidence": "来源", "compatibility_checked": true}}')
    parser.add_argument('--refresh', action='store_true', help='丢弃同日报告缓存，重新请求官方元数据')
    parser.add_argument('--offline', action='store_true', help='只用同日缓存，缺失项标未验证')
    parser.add_argument('--output-dir', type=pathlib.Path, default=ROOT / 'tools/reports/ai/M2', help='报告目录')
    parser.add_argument('--self-test', action='store_true', help='运行内置离线回归，不联网')
    args = parser.parse_args()
    if args.self_test:
        return self_test()
    if args.refresh and args.offline:
        parser.error('--refresh 与 --offline 不能同时使用')
    before = snapshot(ROOT)
    rows = inventory(ROOT)
    date = dt.date.today()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    target = args.output_dir / ('mod-scan-%s.json' % date)
    previous = json.loads(target.read_text()) if target.exists() and not args.refresh else {}
    responses = previous.get('responses', {}) if previous.get('schema') == SCHEMA else {}
    fetcher = Fetcher(responses, args.offline)
    review_path = args.output_dir / '复核.json'
    reviews = json.loads(review_path.read_text()) if review_path.exists() else {}
    minecraft = scalar_fields(ROOT / 'pack/pack.toml', {'versions.minecraft'})['versions.minecraft']
    loader = loader_scan(ROOT, fetcher, minecraft)
    apply_loader_review(loader, reviews.get('_loader'))
    for row in rows:
        if row['source'] == 'curseforge':
            row.update(recommendation='需手查', reason='无 API key，不登录、不填写密钥',
                       source_url='https://www.curseforge.com/projects/' + row['project'])
        elif row['source'] != 'modrinth':
            row.update(recommendation='未验证', reason='未知更新来源')
        else:
            query = urllib.parse.urlencode({'game_versions': json.dumps([minecraft]), 'loaders': json.dumps(['neoforge'])})
            url = API + '/project/' + urllib.parse.quote(row['project'], safe='') + '/version?' + query
            row['source_url'] = url
            try:
                row.update(analyse_versions(json.loads(fetcher.get(url)), row, minecraft))
                apply_review(row, reviews.get(row['key']), ROOT)
            except (ValueError, KeyError, TypeError) as exc:
                row.update(recommendation='未验证', error=str(exc))
    after = snapshot(ROOT)
    gaps = []
    if loader['server_env'] != '一致':
        gaps.append('加载器配置：' + loader['server_env'] + '；禁止以 pack 当前值推定服务器值。')
    if loader.get('error'):
        gaps.append('加载器官方元数据：未验证；' + loader['error'])
    if loader.get('newer') and not loader.get('review'):
        gaps.append('加载器当前版之后的变更日志尚未完成人工判读。')
    pending = [r for r in rows if r['recommendation'] in ('未验证', '建议候选（待人工复核）', '禁止候选（待人工复核）') or r.get('review_error')]
    if pending:
        gaps.append('%s 项模组元数据/变更日志/兼容性未验证；逐项理由见表和 JSON。' % len(pending))
    manual = sum(r['recommendation'] == '需手查' for r in rows)
    if manual:
        gaps.append('%s 项 CurseForge 需手查；任务卡允许无 key 时保留此标记。' % manual)
    if any(r.get('logs') and not r.get('review') for r in rows):
        gaps.append('有新正式版的升级区间尚未全部人工复核。')
    unchanged = before == after
    if not unchanged:
        gaps.append('pack/ops 哈希发生变化，不能出具只读通过结论。')
    blockers = [g for g in gaps if not g.startswith(str(manual) + ' 项 CurseForge')]
    suggested = [r['name'] for r in rows if r['recommendation'] == '建议升']
    if loader['recommendation'] == '建议升':
        suggested.append('NeoForge ' + loader['latest'])
    conclusion = ('建议总监另开 D 卡评估：' + '、'.join(suggested) + '。' if suggested else '本轮没有已核实可建议升级的项目。')
    if blockers:
        conclusion += '证据不全，是否需要 D 卡未验证，不能据此判为本月无需更新。'
    else:
        conclusion += '本月是否开 D 卡：' + ('需要。' if suggested else '暂不需要。')
    next_month = (date.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
    report = dict(schema=SCHEMA, date=str(date), next_scan=str(next_month), state='卡住' if blockers else '完成',
                  minecraft=minecraft, loader=loader, mods=rows, responses=responses,
                  counts=dict(collections.Counter(r['recommendation'] for r in rows)),
                  unchanged=unchanged, snapshots={'before': before, 'after': after}, gaps=gaps, conclusion=conclusion)
    supplement_path = args.output_dir / '补充核查.json'
    if supplement_path.exists():
        supplement = json.loads(supplement_path.read_text(encoding='utf-8'))
        if supplement.get('date') == str(date):
            report['supplemental_evidence'] = supplement
    text = json.dumps(report, ensure_ascii=False, indent=2) + '\n'
    target.write_text(text, encoding='utf-8')
    target.with_suffix('.md').write_text(render(report), encoding='utf-8')
    print(json.dumps({'状态': report['state'], '模组': len(rows), '判定': report['counts'],
                      '加载器': loader['latest'], 'pack/ops未改': unchanged,
                      '报告': str(target.relative_to(ROOT)) if target.is_relative_to(ROOT) else str(target)}, ensure_ascii=False))
    return 2 if blockers else 0


def self_test():
    """有意义的离线判定回归；不替代官方元数据和人工日志复核。"""
    import tempfile
    import unittest
    import io
    from unittest.mock import patch

    class Checks(unittest.TestCase):
        def version(self, ident, day, log='', kind='release', number=None, game='1.21.1', loader='neoforge'):
            return dict(id=ident, project_id='p', date_published='2026-10-%02dT00:00:00Z' % day,
                        version_number=number or ident, name=ident, version_type=kind,
                        game_versions=[game], loaders=[loader], status='listed', changelog=log)

        def scan(self, extra):
            row = dict(project='p', current_id='old', key='example')
            return analyse_versions([self.version('old', 1)] + extra, row, '1.21.1')

        def test_no_update(self):
            self.assertEqual(self.scan([])['recommendation'], '无更新')

        def test_other_game_loader(self):
            self.assertEqual(self.scan([self.version('x', 2, 'Fix crash', game='1.21.11'),
                                        self.version('y', 3, 'Fix crash', loader='fabric')])['recommendation'], '无更新')

        def test_release_under_beta(self):
            result = self.scan([self.version('beta', 3, 'Fix crash', 'beta'), self.version('stable', 2, 'Fix crash')])
            self.assertEqual(result['candidate_id'], 'stable')
            self.assertEqual(result['latest_channel'], '测试版')

        def test_beta_only(self):
            self.assertEqual(self.scan([self.version('b', 2, 'Fix crash', 'beta')])['recommendation'], '测试版不升')

        def test_mislabelled_beta(self):
            self.assertEqual(self.scan([self.version('b', 2, 'Fix crash', number='1.0-beta.1')])['recommendation'], '测试版不升')

        def test_crash_candidate_not_approved(self):
            self.assertEqual(self.scan([self.version('x', 2, 'Fixed a crash on startup')])['recommendation'], '建议候选（待人工复核）')

        def test_middle_version_risk_wins(self):
            result = self.scan([self.version('x', 2, 'Breaking: renamed item IDs'), self.version('y', 3, 'Fixed crash')])
            self.assertEqual(result['recommendation'], '禁止候选（待人工复核）')
            self.assertEqual(len(result['logs']), 2)

        def test_missing_changelog(self):
            self.assertEqual(self.scan([self.version('x', 2)])['recommendation'], '未验证')

        def test_current_missing(self):
            self.assertEqual(analyse_versions([], dict(project='p', current_id='old'), '1.21.1')['recommendation'], '未验证')

        def test_cache_never_needs_network(self):
            fetcher = Fetcher({'https://example.test': {'body': '缓存'}}, True)
            self.assertEqual(fetcher.get('https://example.test'), '缓存')
            with self.assertRaises(ValueError):
                fetcher.get('https://example.test/missing')

        def test_dns_failure_replay_identical(self):
            responses = {}
            fetcher = Fetcher(responses, interval=0)
            urls = ['https://example.test/one', 'https://example.test/two']
            with patch('urllib.request.urlopen', side_effect=urllib.error.URLError(socket.gaierror('域名解析失败'))) as opener:
                for url in urls:
                    with self.assertRaises(ValueError):
                        fetcher.get(url)
                self.assertEqual(opener.call_count, 1)
            frozen = json.dumps(responses, sort_keys=True)
            with patch('urllib.request.urlopen', side_effect=AssertionError('缓存复跑不得联网')):
                replay = Fetcher(responses)
                for url in urls:
                    with self.assertRaises(ValueError):
                        replay.get(url)
            self.assertEqual(json.dumps(responses, sort_keys=True), frozen)

        def test_loader_filter_env_and_review(self):
            with tempfile.TemporaryDirectory() as tmp:
                root = pathlib.Path(tmp)
                (root / 'pack').mkdir()
                (root / 'pack/pack.toml').write_text('[versions]\nneoforge = "21.1.9"\n')
                xml = '<metadata><versioning><versions>' + ''.join('<version>%s</version>' % v for v in
                      ('21.1.9', '21.1.10', '21.1.11-beta', '21.2.99')) + '</versions></versioning></metadata>'
                url = MAVEN + '21.1.10/neoforge-21.1.10-changelog.txt'
                fetcher = Fetcher({MAVEN + 'maven-metadata.xml': {'body': xml}, url: {'body': '21.1.10\nExample change'}}, True)
                loader = loader_scan(root, fetcher, '1.21.1')
                self.assertEqual(loader['latest'], '21.1.10')
                self.assertEqual(loader['server_env'], '未验证：文件不存在')
                env = root / 'ops/files/opt/minecraft/config/server.env'
                env.parent.mkdir(parents=True)
                env.write_text('export NEOFORGE_VERSION="21.1.8"\nSECRET=不得输出\n')
                self.assertEqual(loader_scan(root, fetcher, '1.21.1')['server_env'], '不一致')
                env.write_text('NEOFORGE_VERSION=21.1.9\n')
                self.assertEqual(loader_scan(root, fetcher, '1.21.1')['server_env'], '一致')
                review = dict(current='21.1.9', latest='21.1.10', reviewed_versions=['21.1.10'],
                              reason='样例普通变更，非紧急修复', sources=[url], verdict='观望')
                apply_loader_review(loader, review)
                self.assertEqual(loader['recommendation'], '观望')
                self.assertNotIn('SECRET', json.dumps(loader))

        def test_review_requires_exact_candidate(self):
            row = self.scan([self.version('x', 2, 'Fix crash')])
            apply_review(row, {'candidate_id': 'different'}, ROOT)
            self.assertIn('不匹配', row['review_error'])

        def test_review_does_not_approve_missing_log(self):
            row = self.scan([self.version('x', 2)])
            review = dict(candidate_id='x', reason='样例', sources=['https://example.test'],
                          modids=['example'], modid_evidence='样例', compatibility_checked=True, verdict='建议升')
            apply_review(row, review, ROOT)
            self.assertEqual(row['recommendation'], '未验证')

        def test_python39_toml_and_refs(self):
            with tempfile.TemporaryDirectory() as tmp:
                root = pathlib.Path(tmp)
                meta = root / 'one.toml'
                meta.write_text('name = "含#号" # 注释\n[update.curseforge]\nfile-id = 123\n')
                self.assertEqual(scalar_fields(meta, {'name', 'update.curseforge.file-id'}),
                                 {'name': '含#号', 'update.curseforge.file-id': 123})
                scripts = root / 'pack/kubejs'
                scripts.mkdir(parents=True)
                (scripts / 'x.js').write_text('example:a example:b\nexample:c\nother:x\n')
                ref = references(root, ['example'])
                self.assertEqual(ref['pack/kubejs']['line_count'], 2)
                self.assertFalse(ref['pack/config/ftbquests']['exists'])

    suite = unittest.defaultTestLoader.loadTestsFromTestCase(Checks)
    result = unittest.TextTestRunner(stream=io.StringIO(), verbosity=0).run(suite)
    for test, traceback in result.failures + result.errors:
        print('失败项：%s\n%s' % (test.id(), traceback))
    print('离线回归：%s 项，%s' % (result.testsRun, '通过' if result.wasSuccessful() else '失败'))
    return 0 if result.wasSuccessful() else 1


if __name__ == '__main__':
    sys.exit(main())
