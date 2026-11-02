#!/bin/bash
# 编译客户端自动化小工具（需要给终端/DSH 授予「辅助功能」；仅用于隔离验收客户端）。
set -e
cd "$(dirname "$0")"
clang -O2 -o win win.c -framework ApplicationServices -framework CoreGraphics
clang -O2 -o input input.c -framework ApplicationServices -framework CoreGraphics
clang -O2 -o drag drag.c -framework ApplicationServices
clang -O2 -o loc loc.c -framework ApplicationServices
echo "built: win(窗口列表/权限) input(click x y | key <keycode>) drag(x1 y1 x2 y2) loc(光标) shot.sh <输出名>"
