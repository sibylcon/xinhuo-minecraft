#!/bin/bash
line=$(/tmp/l8tool/win | grep "owner=java" | grep "title=Minecraft NeoForge" | head -1)
wid=$(echo "$line" | sed -n 's/.*wid=\([0-9]*\).*/\1/p')
[ -z "$wid" ] && { echo "no game window"; exit 1; }
dir="${2:-/Users/tirn/Documents/minecraft/tools/reports/lang/l8}"
mkdir -p "$dir"
out="$dir/$1"
screencapture -x -o -l$wid "$out" && echo "$out wid=$wid"
