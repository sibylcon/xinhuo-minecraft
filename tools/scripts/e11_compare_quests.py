"""E11 逐文件比对原生写出；严格保留源键，只放宽数值类型与单物品栈写法。"""
# E13 起停用：旧版任务系统专用，仅供归档证据复查，不可对现行包执行。
import json
import sys
from pathlib import Path
from verify_quests import read_snbt


def compare(source, native):
    changes, errors = [], []

    def walk(a, b, path):
        if isinstance(a, str) and isinstance(b, dict) and path.endswith('.item'):
            if b == {'id': a, 'count': 1}:
                changes.append({'path': path, 'kind': 'item_stack_expansion'})
                return
        if isinstance(a, dict) and isinstance(b, dict):
            for key, val in a.items():
                if key not in b:
                    errors.append({'path': path + '.' + key, 'kind': 'missing', 'source': val})
                else:
                    walk(val, b[key], path + '.' + key)
            for key in b.keys() - a.keys():
                changes.append({'path': path + '.' + key, 'kind': 'native_added_key', 'value': b[key]})
        elif isinstance(a, list) and isinstance(b, list):
            if len(a) != len(b):
                errors.append({'path': path, 'kind': 'list_length', 'source': len(a), 'native': len(b)})
            else:
                for i, (x, y) in enumerate(zip(a, b)):
                    walk(x, y, f'{path}[{i}]')
        elif type(a) is type(b) and a == b:
            return
        elif type(a) in (float, int) and type(b) in (float, int) and a == b:
            changes.append({'path': path, 'kind': 'numeric_type_only'})
        else:
            errors.append({'path': path, 'kind': 'changed', 'source': a, 'native': b})

    left = {str(p.relative_to(source)): p for p in source.rglob('*') if p.is_file()}
    right = {str(p.relative_to(native)): p for p in native.rglob('*') if p.is_file()}
    if left.keys() != right.keys():
        errors.append({'kind': 'file_list', 'missing': sorted(left.keys() - right.keys()), 'added': sorted(right.keys() - left.keys())})
    for name in sorted(left.keys() & right.keys()):
        walk(read_snbt(left[name]), read_snbt(right[name]), name)
    return {'ok': not errors, 'files': sorted(left), 'changes': changes, 'errors': errors}


if __name__ == '__main__':
    result = compare(Path(sys.argv[1]), Path(sys.argv[2]))
    Path(sys.argv[3]).write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'ok': result['ok'], 'changes': len(result['changes']), 'errors': len(result['errors'])}))
    sys.exit(0 if result['ok'] else 1)
