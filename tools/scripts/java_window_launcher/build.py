#!/usr/bin/env python3
"""创建独立原生入口；不修改既有启动器、运行时、游戏源或世界。"""
import argparse
import json
import pathlib
import plistlib
import shutil
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[3]
SOURCE = pathlib.Path(__file__).resolve().parent
OUT = ROOT / 'tools/reports/java-window-fix'
JAVA = ROOT / 'tools/temurin-21/jdk-21.0.13+9/Contents/Home'
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--mode', choices=['probe', 'client'], default='probe')
options = parser.parse_args()
app = OUT / 'Java窗口验证.app'
contents = app / 'Contents'
(contents / 'MacOS').mkdir(parents=True, exist_ok=True)
(contents / 'Resources').mkdir(exist_ok=True)
subprocess.run(['clang', '-framework', 'Foundation', str(SOURCE / 'launcher.m'),
                '-o', str(OUT / 'launcher')], check=True)
shutil.copy2(OUT / 'launcher', contents / 'MacOS/launcher')
plist = {'CFBundleExecutable': 'launcher', 'CFBundleIdentifier': 'local.liandong.java-binding-probe',
         'CFBundleName': 'Java窗口验证', 'CFBundleDisplayName': 'Java窗口验证',
         'CFBundlePackageType': 'APPL', 'CFBundleVersion': '1', 'NSHighResolutionCapable': True}
(contents / 'Info.plist').write_bytes(plistlib.dumps(plist))
if options.mode == 'probe':
    subprocess.run([str(JAVA / 'bin/javac'), '-d', str(OUT), str(SOURCE / 'BindingProbe.java')], check=True)
    arguments = ['-cp', str(OUT), 'BindingProbe']
    directory = OUT
else:
    # 原参数含隔离离线身份；不添加联网参数，不触碰正在运行的客户端。
    arguments = json.loads((ROOT / 'tools/client-test/launch-args.json').read_text())
    directory = ROOT / 'tools/client-test'
config = {'java_home': str(JAVA), 'working_directory': str(directory),
          'arguments': arguments, 'log': str(OUT / (options.mode + '.log'))}
(contents / 'Resources/launcher.json').write_text(json.dumps(config, ensure_ascii=False, indent=2) + '\n')
print('入口已构建，未启动：', app)
