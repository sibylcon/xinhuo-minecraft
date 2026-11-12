"""依据任务风险与可验证性提前选模型，按整卡统计结果。"""

import re


COMPLEX_WORK = re.compile(r'架构|新系统|陌生API|性能|疑难|迁移|并发|持久化|SDK|跨系统', re.I)


def select(task, role, config, history=None):
    if role != 'worker':
        return {'provider': 'codex', 'reason': '独立会话复核关键差异并亲手重跑验收'}
    explicit_complex = task.get('complexity', '') in ('high', 'unknown')
    bounded = (task.get('risk') == 'low' and task.get('checks') and task.get('review_checks')
               and not task.get('needs_server') and len(task.get('_paths', task.get('write', []))) <= 3
               and not task.get('cross_system') and not task.get('unfamiliar_api'))
    difficult = explicit_complex or COMPLEX_WORK.search(task.get('title', ''))
    record = (history or {}).get('goat', {})
    unreliable = record.get('completed_tasks', 0) >= 3 and record.get('success_rate', 1) < 0.7
    if bounded and not difficult and not unreliable and task.get('_repair_round', 0) < 2:
        return {'provider': 'goat', 'reason': '低风险、边界明确、已有锁定自动反例，DeepSeek承担实现'}
    return {'provider': 'codex', 'reason': '复杂度、风险或验证边界要求高能力模型直接处理'}
