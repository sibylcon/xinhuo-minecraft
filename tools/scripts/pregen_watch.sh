#!/bin/bash
# O7/O9 预生成看守（线上 /root 运行）：按 QUEUE 逐维度跑 Chunky，无人在线才跑，有人上线暂停；05:00 重启后自动续跑。
# 用法：nohup bash /root/pregen_watch.sh > /root/pregen.log 2>&1 &
# 每个维度完成写 /root/pregen-<维度>.done，全部完成后退出。
LOG=/opt/minecraft/server/logs/latest.log
QUEUE=(
  "minecraft:the_nether 0 0 1500"
  "twilightforest:twilight_forest 0 0 1500"
  "undergarden:undergarden 0 0 1500"
  "minecraft:the_end 0 0 2000"
)
ts() { date '+%m-%d %H:%M:%S'; }
players() { mc cmd list 2>/dev/null | sed -n 's/.*There are \([0-9]*\) of.*/\1/p' | head -1; }
running() { mc cmd "chunky progress" 2>/dev/null | grep -q "Task running"; }
done_file() { echo "/root/pregen-${1//:/_}.done"; }
start_task() {
  mc cmd "chunky world $1" >/dev/null
  mc cmd "chunky center $2 $3" >/dev/null
  mc cmd "chunky radius $4" >/dev/null
  mc cmd "chunky start"
}

for item in "${QUEUE[@]}"; do
  read -r dim cx cz radius <<<"$item"
  DONE=$(done_file "$dim")
  [[ -f $DONE ]] && continue
  echo "$(ts) 排到 $dim 半径 $radius"
  while [[ ! -f $DONE ]]; do
    sleep 30
    if ! systemctl is-active -q minecraft; then echo "$(ts) 服务未运行，等待"; continue; fi
    grep -q "Task finished for $dim" "$LOG" 2>/dev/null && { touch "$DONE"; echo "$(ts) $dim 完成"; break; }
    n=$(players); [[ -z $n ]] && { echo "$(ts) rcon 未就绪"; continue; }
    if running; then
      if ((n > 0)); then mc cmd "chunky pause" >/dev/null; echo "$(ts) $n 人在线，暂停"
      else echo "$(ts) $(mc cmd 'chunky progress' | tr '\n' ' ')"; fi
    elif ((n == 0)); then
      out=$(mc cmd "chunky continue" 2>&1 | tr '\n' ' ')
      # 任务只在内存里，重启后或尚未开始时 continue 报 No tasks to continue（无暂停任务时亦然）；按本维度参数 start（跳过已有区块）。
      if [[ $out == *"No tasks"* ]]; then out=$(start_task "$dim" "$cx" "$cz" "$radius" 2>&1 | tr '\n' ' '); fi
      echo "$(ts) 无人，继续：$out"
    fi
  done
done
echo "$(ts) 全部完成"
