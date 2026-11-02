#!/usr/bin/env python3
"""汇总一次测试服启动：墙钟、Done 时间、ERROR/WARN 数量与覆写冲突。用法: python3 -I run_summary.py <服务端目录>"""
import re, datetime, sys, os
d = sys.argv[1]
L = open(os.path.join(d, "logs", "latest.log"), encoding="utf-8", errors="replace").read().splitlines()
e = float(open(os.path.join(d, ".launch_epoch")).read())
done = [l for l in L if "Done (" in l]
print("Done 行:", done[0][:150] if done else "无")
if done:
    ts = re.match(r"^\[\S+ (\d+:\d+:\d+\.\d+)\]", done[0]).group(1)
    launch = datetime.datetime.fromtimestamp(e)
    t = datetime.datetime.combine(launch.date(), datetime.datetime.strptime(ts, "%H:%M:%S.%f").time())
    print("墙钟（JVM 启动 → Done）: %.1f 秒" % (t - launch).total_seconds())
print("ERROR:", sum("/ERROR]" in l for l in L), " WARN:", sum("/WARN]" in l for l in L), " FATAL:", sum("/FATAL]" in l for l in L))
print("覆写冲突/注入失败:", [l[:160] for l in L if re.search(r"overwrite conflict|InvalidInjection|Critical injection|apply failed", l)] or "无")
