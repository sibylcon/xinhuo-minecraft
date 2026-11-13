#!/bin/zsh
set -eu
PROJECT_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$PROJECT_ROOT"
python3 tools/project/manage.py build
python3 tools/project/manage.py start
open "$PROJECT_ROOT/docs/项目管理/index.html"
