import json
c = json.load(open("config/cost.json"))
r = json.load(open("rules/limits.json"))
print("OK" if c["furnace_fuel"] <= r["furnace_fuel_max"] else "FAIL: furnace_fuel 超过 rules/limits.json 上限")
