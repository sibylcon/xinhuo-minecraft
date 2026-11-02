#!/bin/sh
# 启动本地测试服：参数为服务端目录。stdin 接到命名管道 console.fifo，便于从外部发送 stop 等命令。
set -e
D="$1"
J=/Users/tirn/Documents/minecraft/tools/temurin-21/jdk-21.0.13+9/Contents/Home/bin/java
cd "$D"
rm -f console.fifo
mkfifo console.fifo
python3 -I -c 'import time; print(time.time())' > .launch_epoch
echo $$ > .server_pid
exec 3<>console.fifo
exec "$J" -Xms5G -Xmx5G @libraries/net/neoforged/neoforge/21.1.264/unix_args.txt nogui <&3 > console.out 2>&1
