#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
exec python3 - "$@" <<'PY'
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

root = Path.cwd()
module = root / 'pack/compat/xinhuo-region'
test_inputs = Path(os.environ.get('XINHUO_REGION_BUILD_INPUTS') or root / 'test-server').resolve()
jdk = Path(os.environ.get('XINHUO_REGION_JDK') or root / 'tools/temurin-21/jdk-21.0.13+9/Contents/Home').resolve()
lock = json.loads((module / 'compile-lock.json').read_text())
parser = argparse.ArgumentParser(description='以锁定的 Java 21 和哈希校验过的依赖编译兼容模组')
parser.add_argument('--check-inputs', action='store_true', help='仅核依赖，不编译或改动 JAR')
parser.add_argument('--output', type=Path, default=root / 'pack/mods/xinhuo-region-0.1.0.jar')
args = parser.parse_args()
javac = jdk / 'bin/javac'
jar = jdk / 'bin/jar'
if not javac.is_file() or not jar.is_file():
    parser.exit(1, f'缺锁定 JDK：{jdk}\n')
actual = subprocess.check_output([javac, '-fullversion'], stderr=subprocess.STDOUT, text=True).strip()
if actual.rsplit('"', 2)[-2:] != [lock['javac'], '']:
    parser.exit(1, f'编译器版本不符：要求 {lock["javac"]}，实际 {actual}\n')

errors, classpath = [], []
for dependency in lock['classpath']:
    source = test_inputs / dependency['path']
    nested = dependency.get('entry')
    label = str(source) if not nested else f'{source}!/{nested}'
    try:
        if nested:
            with zipfile.ZipFile(source) as archive:
                data = archive.read(nested)
        else:
            data = source.read_bytes()
        if hashlib.sha256(data).hexdigest() != dependency['sha256']:
            errors.append(f'依赖哈希不符：{label}')
        classpath.append((source, nested, data if nested else None))
    except (OSError, KeyError, zipfile.BadZipFile) as error:
        errors.append(f'依赖不可用：{label}（{error}）')
if errors:
    parser.exit(1, '\n'.join(errors) + '\n')
if args.check_inputs:
    print(f'兼容模组依赖 {len(classpath)} 项哈希一致，javac {lock["javac"]}')
    raise SystemExit(0)

output = args.output.resolve()
with tempfile.TemporaryDirectory(prefix='.xinhuo-region-', dir=output.parent) as scratch:
    build = Path(scratch)
    classes = build / 'classes'
    classes.mkdir()
    entries = []
    for source, nested, data in classpath:
        if nested:
            source = build / Path(nested).name
            source.write_bytes(data)
        entries.append(str(source))
    inputs = sorted((module / 'src/main/java').rglob('*.java'))
    subprocess.run([javac, '-proc:none', '--release', '21', '-cp', os.pathsep.join(entries),
                    '-d', classes, *inputs], check=True)
    shutil.copytree(module / 'src/main/resources', classes, dirs_exist_ok=True)
    package = build / 'region.jar'
    subprocess.run([jar, '--create', '--date=1980-01-01T00:00:02Z', '--file', package, '-C', classes, '.'], check=True)
    package.replace(output)
    print(f'{hashlib.sha256(output.read_bytes()).hexdigest()}  {output}')
PY
