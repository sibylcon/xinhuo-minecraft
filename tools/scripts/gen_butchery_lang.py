#!/usr/bin/env python3
"""L2 Butchery 汉化生成器（一次性工具；产物 pack/kubejs/assets/butchery/lang/zh_cn.json 已提交）。

把 tools/reports/lang/l1-keys.json 里 butchery 的 P1+P2 英文按词表组合成中文，
并保证 628 个英文值全部有译；未覆盖的会列出来并以退出码 1 结束。

注意：重跑会用词表重新生成整个文件，**会覆盖之后在 zh_cn.json 上做的人工修订**；
后续批次只改 zh_cn.json 或在词表上改，不要随手重跑本脚本。
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
KEYS = os.path.join(ROOT, "tools/reports/lang/l1-keys.json")
OUT = os.path.join(ROOT, "pack/kubejs/assets/butchery/lang/zh_cn.json")

MOB = {
    "All Black Cat": "全黑猫", "Black Cat": "黑猫", "British Shorthair Cat": "英国短毛猫",
    "Calico Cat": "三花猫", "Cat": "猫", "Jellie Cat": "杰利猫", "Persian Cat": "波斯猫",
    "Ragdoll Cat": "布偶猫", "Red Cat": "红猫", "Siamese Cat": "暹罗猫", "Tabby Cat": "虎斑猫",
    "White Cat": "白猫",
    "Axolotl": "美西螈", "Blue Axolotl": "蓝美西螈", "Brown Axolotl": "棕美西螈",
    "Cyan Axolotl": "青美西螈", "Gold Axolotl": "金美西螈", "Leucistic Axolotl": "白化美西螈",
    "Bat": "蝙蝠", "Bee": "蜜蜂", "Camel": "骆驼", "Cave Spider": "洞穴蜘蛛", "Chicken": "鸡",
    "Cod": "鳕鱼", "Cow": "牛", "Creeper": "苦力怕", "Dolphin": "海豚", "Donkey": "驴",
    "Dragon": "巨龙", "Drowned": "溺尸", "Elder Guardian": "远古守卫者", "Ender Dragon": "末影龙",
    "Enderman": "末影人", "Endermite": "末影螨", "Evoker": "唤魔者", "Fox": "狐狸",
    "Glow Squid": "发光鱿鱼", "Goat": "山羊", "Gray Frog": "灰蛙", "Green Frog": "绿蛙",
    "Guardian": "守卫者", "Hoglin": "疣猪兽", "Horse": "马", "Husk": "尸壳",
    "Iron Golem": "铁傀儡", "Llama": "羊驼", "Magma": "岩浆怪", "Mooshroom": "哞菇",
    "Brown Mooshroom": "棕哞菇", "Red Mooshroom": "红哞菇", "Mule": "骡子", "Ocelot": "豹猫",
    "Orange Frog": "橙蛙", "Panda": "熊猫", "Phantom": "幻翼", "Pig": "猪", "Piglin": "猪灵",
    "Piglin Brute": "猪灵蛮兵", "Pillager": "掠夺者", "Player": "玩家", "Polar Bear": "北极熊",
    "Polarbear": "北极熊", "Pufferfish": "河豚", "Rabbit": "兔子", "Ravager": "劫掠兽",
    "Salmon": "鲑鱼", "Sheep": "绵羊", "Shulker": "潜影贝", "Silverfish": "蠹虫",
    "Skeleton": "骷髅", "Skeleton Horse": "骷髅马", "Slime": "史莱姆", "Sniffer": "嗅探器",
    "Snowy Fox": "雪狐", "Spider": "蜘蛛", "Squid": "鱿鱼", "Stray": "流浪者",
    "Strider": "炽足兽", "Turtle": "海龟", "Villager": "村民", "Vindicator": "卫道士",
    "Wither": "凋灵", "Frog": "青蛙", "Fish": "鱼",
    "Warden": "监守者", "Witch": "女巫", "Wither Skeleton": "凋灵骷髅", "Wolf": "狼",
    "Zoglin": "僵尸疣猪兽", "Zombie": "僵尸", "Zombie Horse": "僵尸马",
    "Zombie Villager": "僵尸村民", "Zombified Piglin": "僵尸猪灵",
}

PART = {
    "Carcass": "尸体", "Corpse": "遗体", "Head Mount": "头挂饰", "Head": "头颅",
    "Skeleton": "骨架", "Skin": "皮", "Fur": "毛皮", "Pelt": "皮毛", "Rug": "毛毯",
    "Eye": "眼睛", "Spike": "尖刺", "Wings": "翅膀", "Wing": "翅膀", "Chunks": "碎块",
    "Foot": "爪", "Hoof": "蹄", "Heart": "心脏",
}

FOOD = {
    "Axolotl Fillet": "美西螈肉片", "Bat Meat": "蝙蝠肉", "Bee Back Meat": "蜜蜂背肉",
    "Beef Mince": "牛肉末", "Blood Sausage": "血肠", "Blood Sausages": "血肠",
    "Camel Meat": "骆驼肉", "Cat Meat": "猫肉", "Cave Spider Leg": "洞穴蜘蛛腿",
    "Chicken Leg": "鸡腿", "Chicken Wing": "鸡翅", "Chuck Steak": "肩胛牛排",
    "Cod Fillet": "鳕鱼片", "Creeper Leg": "苦力怕腿", "Creeper Steak": "苦力怕排",
    "Dolphin Meat": "海豚肉", "Donkey Steak": "驴排", "Dragon Meat": "龙肉",
    "Elder Guardian Meat": "远古守卫者肉", "Enderman Heart": "末影人之心",
    "Enderman Intestines": "末影人肠", "Enderman Kidney": "末影人腰子",
    "Enderman Liver": "末影人肝", "Enderman Lungs": "末影人肺", "Enderman Steak": "末影人排",
    "Enderman Stomach": "末影人胃", "Endermite Chunks": "末影螨碎块", "Evoker Meat": "唤魔者肉",
    "Fox Meat": "狐狸肉", "Gray Frog Leg": "灰蛙腿", "Green Frog Leg": "绿蛙腿",
    "Orange Frog Leg": "橙蛙腿", "Guardian Meat": "守卫者肉", "Ham": "火腿",
    "Hoglin Chunk": "疣猪兽肉块", "Horse Meat": "马肉", "Human Meat": "人肉",
    "Lamb Loin": "羊里脊", "Lamb Mince": "羊肉末", "Lamb Rib": "羊肋排",
    "Lamb Shoulder": "羊肩肉", "Lamb Sirloin": "羊西冷", "Leg Of Lamb": "羊腿",
    "Llama Steak": "羊驼排", "Mule Steak": "骡排", "Ocelot Meat": "豹猫肉",
    "Panda Steak": "熊猫排", "Pillager Meat": "掠夺者肉", "Polar Bear Meat": "北极熊肉",
    "Pork Belly": "五花肉", "Pork Leg": "猪腿", "Pork Loin": "猪里脊",
    "Pork Shoulder": "猪肩肉", "Pufferfish": "河豚", "Ravager Meat": "劫掠兽肉",
    "Ribeye Steak": "肋眼牛排", "Rump Steak": "臀肉牛排", "Salmon": "鲑鱼",
    "Sausage": "香肠", "Sausages": "香肠", "Shulker Meat": "潜影贝肉",
    "Silverfish Chunks": "蠹虫碎块", "Sirloin Steak": "西冷牛排", "Sniffer Steak": "嗅探器排",
    "Spider Leg": "蜘蛛腿", "Strider Meat": "炽足兽肉", "T-bone Steak": "T骨牛排",
    "Turtle Meat": "海龟肉", "Villager Steak": "村民排", "Vindicator Meat": "卫道士肉",
    "Warden Meat": "监守者肉", "Witch Meat": "女巫肉", "Wolf Meat": "狼肉",
    "Heart": "心脏",
}

WOOD = {
    "Acacia": "金合欢木", "Birch": "白桦木", "Crimson": "绯红木", "Dark Oak": "深色橡木",
    "Jungle": "丛林木", "Mangrove": "红树木", "Metal": "金属", "Oak": "橡木",
    "Spruce": "云杉木", "Warped": "诡异木",
}

MAT = {"Bone": "骨", "Copper": "铜", "Diamond": "钻石", "Gold": "金", "Iron": "铁",
       "Netherite": "下界合金"}
TOOL = {"Cleaver": "劈刀", "Hacksaw": "锯刀", "Hammer": "锤子", "Skinning Knife": "剥皮刀"}

EXPLICIT = {
    # —— 方块 ——
    "Barrel of Bones": "骨桶", "Barrel of Cod": "鳕鱼桶", "Barrel of Salmon": "鲑鱼桶",
    "Basin": "盆", "Blood": "血", "Blood Grate": "血液格栅", "Blood Puddle": "血泊",
    "Blood Splatter": "飞溅的血迹", "Butcher Display": "屠夫展示台",
    "Butcher Statue": "屠夫雕像", "Butchers Table": "屠夫台", "Counter": "柜台",
    "Cash Register": "收银机", "Canopy": "遮篷", "Deepslate Sulfur Ore": "深层硫磺矿石",
    "Diorite Brick Slab": "闪长岩砖台阶", "Diorite Brick Stairs": "闪长岩砖楼梯",
    "Diorite Bricks": "闪长岩砖", "Dragon Scale Block": "龙鳞块",
    "Elder Spike Trap": "远古尖刺陷阱", "Empty Head Mount": "空头挂饰",
    "Floorstanding Sign": "落地告示牌", "Freezer": "冷冻柜", "Hanging Rope": "吊绳",
    "Large Empty Head Mount": "大号空头挂饰", "Meat Grinder": "绞肉机",
    "Metal Butchers Table": "金属屠夫台", "Metal Tray": "金属托盘",
    "Salt Formation": "盐晶簇", "Skin Rack": "皮革晾架", "Small Empty Head Mount": "小号空头挂饰",
    "Spike Trap": "尖刺陷阱", "Sulfur Ore": "硫磺矿石", "Taxidermy Station": "标本台",
    "Taxidermy Table": "标本桌", "Wooden Spit Rotisserie": "木制旋转烤肉架",
    "Sulfur": "硫磺", "Salt": "盐", "Sand": "沙子", "Sponge": "海绵",
    "Empty Turtle Shell": "空龟壳", "Turtle Shell": "龟壳",
    "Trimmed Dragon Head Mount": "装饰过的龙头挂饰",
    "Trimmed Ender Dragon Head Mount": "装饰过的末影龙头挂饰",
    "Trimmed Warden Head Mount": "装饰过的监守者头挂饰",
    # —— 物品 ——
    "Animal Fat": "动物油脂", "Bottle of Blood": "血瓶", "Bottle of Infected Blood": "感染血瓶",
    "Bottle of Sulfuric Acid": "硫酸瓶", "Broken Wishbone": "断裂的许愿骨",
    "Bucket of Blood": "血桶", "Bucket of Infected Blood": "感染血桶",
    "Butchers Apron": "屠夫围裙", "Butchers Papers": "屠夫文书", "Calamari": "鱿鱼圈",
    "Cling Film": "保鲜膜", "Coins": "硬币", "Crackling": "猪油渣",
    "Deep Smithing Template": "深层锻造模板", "Dragon Bone": "龙骨",
    "Dragon Scale Boots": "龙鳞靴子", "Dragon Scale Chestplate": "龙鳞胸甲",
    "Dragon Scale Helmet": "龙鳞头盔", "Dragon Scale Ingot": "龙鳞锭",
    "Dragon Scale Leggings": "龙鳞护腿", "Dragon Scales": "龙鳞",
    "Dragon Smithing Template": "龙类锻造模板", "Evoker Boots": "唤魔者靴子",
    "Evoker Mask": "唤魔者面具", "Evoker Robe Bottom": "唤魔者长袍下摆",
    "Evoker Robe Top": "唤魔者长袍上衣", "Eye": "眼睛", "Flesh": "血肉",
    "Frog Balloon": "青蛙气球", "Fur Boots": "毛皮靴子", "Fur Hood": "毛皮兜帽",
    "Fur Jacket": "毛皮外套", "Fur Leggings": "毛皮护腿", "Gold  Hammer": "金锤",
    "Honey Stomach": "蜜胃", "Hook": "钩子", "Icey Bone": "冰骨",
    "Icey Bone Meal": "冰骨粉", "Infected Blood": "感染的血", "Intestines": "肠子",
    "Iron Golem Arms": "铁傀儡手臂", "Iron Golem Body": "铁傀儡躯干",
    "Iron Golem Head": "铁傀儡头颅", "Iron Golem Legs": "铁傀儡腿", "Jar": "罐子",
    "Kidney": "腰子", "Life Essence": "生命精华", "Liver": "肝", "Lungs": "肺",
    "Magic Wishbone": "魔法许愿骨", "Meat Scraps": "碎肉", "Menu": "菜单",
    "Pestle & Mortar": "研杵与研钵", "Photos": "照片", "Piglin Brute Armor": "猪灵蛮兵盔甲",
    "Pillager Boots": "掠夺者靴子", "Pillager Mask": "掠夺者面具",
    "Pillager Robe Bottom": "掠夺者长袍下摆", "Pillager Robe Top": "掠夺者长袍上衣",
    "Plastic Sheet": "塑料膜", "Plastic Sheet Corner": "塑料膜边角", "Poison Sac": "毒囊",
    "Rag": "破布", "Sausage Attachment": "香肠挂件", "Sculk Bone": "幽匿骨",
    "Sculk Bone Meal": "幽匿骨粉", "Spiked Dragon Bone": "带刺龙骨", "Stomach": "胃",
    "Stray Necklace": "流浪者项链", "Tentacles": "触手", "The Mighty Meatball": "至尊肉丸",
    "Turtle Shell Boots": "龟壳靴子", "Turtle Shell Chestplate": "龟壳胸甲",
    "Turtle Shell Fragment": "龟壳碎片", "Turtle Shell Leggings": "龟壳护腿",
    "Vindicator Boots": "卫道士靴子", "Vindicator Mask": "卫道士面具",
    "Vindicator Robe Bottom": "卫道士长袍下摆", "Vindicator Robe Top": "卫道士长袍上衣",
    "Wishbone": "许愿骨", "Heart": "心脏", "Brain": "脑", "Hoof": "蹄",
    "Iron Golem": "铁傀儡", "Sheep skeleton": "绵羊骨架", "Skeleton": "骷髅", "Witches Hat": "女巫帽", "Witches Robes": "女巫长袍",
    "Wither Bone": "凋灵骨", "Wither Bone Meal": "凋灵骨粉", "Withered Heart": "枯萎之心",
    "Withers Blessing": "凋灵祝福",
    # —— 生物/附魔/效果/界面 ——
    "Dragon": "巨龙", "Turtle Shell": "龟壳船", "Pillager?": "掠夺者？", "Butcher": "屠夫", "Hunter": "猎人",
    "Allows carcasses to drop when placed on weapons and tools.": "附在武器或工具上时，让被击杀的生物掉落尸体。",
    "Allows carcasses to drop when placed on bows and crossbows.": "附在弓或弩上时，让被击杀的生物掉落尸体。",
    "Inventory": "物品栏", "Butchery: Blocks": "屠宰：方块", "Butchery: Carcasses": "屠宰：尸体",
    "Butchery: Foods": "屠宰：食物", "Butchery: Items": "屠宰：物品",
    "Cow Poster": "奶牛海报", "Jmods": "Jmods",
    "Protects the wearer from freezing and taking damage when submered in powdered snow.":
        "保护佩戴者免于冻伤，以及在细雪中受到的伤害。",
    # —— 工具提示 ——
    "§7A spike trap made from Elder Guardian spikes. Applies mining fatigue effect and damageon contact":
        "§7用远古守卫者的尖刺制成的尖刺陷阱。接触时造成伤害并施加挖掘疲劳。",
    "§7Causes random events. §4Do not use in your base!":
        "§7会引发随机事件。§4不要在基地里使用！",
    "§8A magical necklace that prevents freezing": "§8能防止冻伤的神奇项链",
    "§8Converts grass into sculk": "§8把草方块转化为幽匿块",
    "§8Converts regular roses into wither roses": "§8把普通玫瑰转化为凋灵玫瑰",
    "§8Freezes water turning it into ice": "§8使水冻结成冰",
    "§8[WIP] Currently has no use..": "§8[尚未完成] 目前还没有用途..",
    "§8§oRight click the coin on a cash register to redeem.":
        "§8§o在收银机上右键硬币即可兑换。",
    "§8§oRight click whilst holding in your off hand with a knife in your main.":
        "§8§o副手持此物、主手持刀时右键。",
    "§o§7A special reward for those who find Butcherys secrets!":
        "§o§7给发现屠夫秘密者的特别奖励！",
}

SUBTITLES = {
    "subtitles.acid": "酸液腐蚀", "subtitles.cha_ching": "收银机叮咚",
    "subtitles.coin": "硬币叮当", "subtitles.crumbling": "方块崩塌",
    "subtitles.deflate": "泄气", "subtitles.drawer_close": "抽屉关闭",
    "subtitles.drawer_open": "抽屉打开", "subtitles.hacksaw": "锯切",
    "subtitles.inflate": "充气", "subtitles.rope": "绳索摩擦",
    "subtitles.water_freezing": "水结冰", "subtitles.wishbone_break": "许愿骨折断",
}


CODES = re.compile(r"^(§.)*")


def resolve(en, depth=0):
    if depth > 4:
        return None
    if en in EXPLICIT:
        return EXPLICIT[en]
    m = re.match(r"^((?:§.)+)(.*)$", en)
    if m:
        rest = resolve(m.group(2), depth + 1)
        if rest:
            return m.group(1) + rest
    if en in FOOD:
        return FOOD[en]
    if en.startswith("Rotten "):
        rest = resolve(en[7:], depth + 1)
        if rest:
            return "腐烂的" + rest
    if en.startswith("Drained "):
        rest = resolve(en[8:], depth + 1)
        if rest:
            return "放干血的" + rest
    for p in ("Raw ", "Cooked "):
        if en.startswith(p):
            rest = resolve(en[len(p):], depth + 1)
            if rest:
                return ("生" if p == "Raw " else "熟") + rest
    norm = " ".join(en.split())
    if norm.endswith(" Butchers Table"):
        w = norm[: -len(" Butchers Table")]
        if w in WOOD:
            return WOOD[w] + "屠夫台"
    for mat, mzh in MAT.items():
        for tool, tzh in TOOL.items():
            if norm == f"{mat} {tool}":
                return mzh + tzh
    for mob in sorted(MOB, key=len, reverse=True):
        if norm.startswith(mob + " "):
            part = norm[len(mob) + 1:]
            for p in sorted(PART, key=len, reverse=True):
                if part == p:
                    return MOB[mob] + PART[p]
    return None


def main():
    db = json.load(open(KEYS, encoding="utf-8"))["butchery-5.3.1-neoforge-1.21.1.jar"]
    src = {}
    for cls in ("P1", "P2"):
        src.update(db[cls])
    out, missing = {}, []
    for k, en in src.items():
        zh = resolve(en) if en else SUBTITLES.get(k)
        if zh is None:
            missing.append((k, en))
        else:
            out[k] = zh
    if missing:
        print(f"未翻译 {len(missing)} 条：")
        for k, en in missing:
            print("  ", k, "=", en)
        return 1
    json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=2, sort_keys=True)
    open(OUT, "a", encoding="utf-8").write("\n")
    vals = json.load(open(OUT, encoding="utf-8"))
    print(f"写入 {OUT}：{len(vals)} 键，唯一英文值 {len(set(src.values()))} 个全部有译")
    return 0


if __name__ == "__main__":
    sys.exit(main())
