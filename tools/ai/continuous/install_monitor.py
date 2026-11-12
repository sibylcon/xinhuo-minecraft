#!/usr/bin/env python3
"""编译薪火本地进度窗口，可选在桌面建立入口。"""

import argparse
import os
from pathlib import Path
import plistlib
import subprocess
import sys


def build(root, desktop=False):
    source = root / 'tools/ai/continuous/Monitor.swift'
    app = root / 'work/continuous/薪火研发.app'
    contents = app / 'Contents'
    binary = contents / 'MacOS/薪火研发'
    binary.parent.mkdir(parents=True, exist_ok=True)
    cache = root / 'work/continuous/swift-module-cache'
    cache.mkdir(parents=True, exist_ok=True)
    temporary = binary.with_suffix('.building')
    subprocess.run([
        '/usr/bin/swiftc', '-parse-as-library', '-O',
        '-module-cache-path', str(cache), str(source),
        '-o', str(temporary), '-framework', 'SwiftUI', '-framework', 'AppKit',
    ], check=True, cwd=root)
    temporary.replace(binary)
    info = {
        'CFBundleExecutable': '薪火研发',
        'CFBundleIdentifier': 'local.xinhuo.research-monitor',
        'CFBundleName': '薪火研发',
        'CFBundleDisplayName': '薪火研发',
        'CFBundlePackageType': 'APPL',
        'CFBundleShortVersionString': '1.0',
        'CFBundleVersion': '1',
        'LSMinimumSystemVersion': '13.0',
        'NSHighResolutionCapable': True,
        'XinhuoRoot': str(root),
    }
    info_path = contents / 'Info.plist'
    temporary_info = info_path.with_suffix('.building')
    with temporary_info.open('wb') as handle:
        plistlib.dump(info, handle)
    temporary_info.replace(info_path)
    subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(app)], check=True)
    if desktop:
        desktop_path = Path.home() / 'Desktop/薪火研发.app'
        if desktop_path.is_symlink() and desktop_path.resolve() == app.resolve():
            print('桌面入口已存在')
        elif os.path.lexists(desktop_path):
            raise FileExistsError(f'桌面已有同名内容，已保留。请从这里打开 {app}')
        else:
            desktop_path.symlink_to(app, target_is_directory=True)
            print(f'桌面入口已建立 {desktop_path}')
    print(f'窗口已编译 {app}')
    return app


def main():
    parser = argparse.ArgumentParser(description='编译薪火研发窗口')
    parser.add_argument('--desktop', action='store_true', help='在桌面建立入口，同名文件保留')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[3]
    try:
        build(root, args.desktop)
    except (OSError, subprocess.CalledProcessError) as error:
        print(f'安装未完成 {error}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
