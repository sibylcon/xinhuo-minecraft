#!/usr/bin/env python3
"""按固定包锁准备本地SDK与中文窗口。"""
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[3]
SOURCE = Path(__file__).resolve().parent
RUNTIME = ROOT / 'work/continuous/pi-runtime'


def main():
    RUNTIME.mkdir(parents=True, exist_ok=True)
    for name in ('package.json', 'package-lock.json'):
        shutil.copyfile(SOURCE / name, RUNTIME / name)
    subprocess.run(['npm', 'ci', '--prefix', str(RUNTIME), '--ignore-scripts', '--no-audit', '--no-fund'], check=True)
    official = RUNTIME / 'node_modules/@commandcode/pi-commandcode-provider/index.ts'
    shutil.copyfile(official, RUNTIME / 'commandcode-provider.ts')
    subprocess.run([sys.executable, str(SOURCE / 'install_monitor.py'), '--desktop'], check=True)
    print('固定版本Pi及中文窗口已准备，可打开桌面薪火研发。')


if __name__ == '__main__':
    main()
