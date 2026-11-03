// PHASES: run
// K3-B：原生玩家、真实箱子数据/点击与交易落盘；仅隔离临时世界。
// T12：菜单重排、真实穿戴与快捷栏、传送合页、讨伐门。
// T14 火候与四栏排行、T15 活市场、T16 十三门已同步；价格公式本身由 t15 覆盖。
// G5：七系技能平均位于(4,2)；传送页以「我的家」合并家管理入口。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '', onlinePlayer = null;
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var NbtIo = Java.loadClass('net.minecraft.nbt.NbtIo');
    var Resource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
    var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_menu.json'))), tracked = [];
    var fresh = function(name) {
      var p = LDTest.player(server, name);
      LDSkills.CATS.forEach(id => API.getCategory(RL.parse('liandong:' + id)).get().unlock(p));
      tracked.push(p); return p;
    };
    var save = p => NbtIo.writeCompressed(p.saveWithoutId(new NBT()), String(server.getWorldPath(Resource.PLAYER_DATA_DIR)) + '/' + p.uuid + '.dat');
    var tx = (p, kind, key, day) => LDShop.transact(server, p, kind, key, day || null, save);
    var balance = p => LDShop.balance(LDShop.snapshot(p));
    var count = function(p, id) {
      var n = 0;
      for (var i = 0; i < 36; i++) { var s = p.getInventory().getItem(i); if (String(s.id) === id) n += s.getCount(); }
      return n;
    };
    var invText = p => LDShop.snapshot(p).map(s => String(s)).join('|');
    var open = function(p, page) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, page);
      if (!p.containerMenu.data) throw Error('没有生成真实 CustomChestMenu');
      return p.containerMenu.data;
    };
    var item = (g, x, y) => g.getSlot(x, y).getItem();
    var name = (g, x, y) => String(item(g, x, y).getHoverName().getString());
    var lore = function(g, x, y) {
      var v = item(g, x, y).get(Components.LORE), a = [];
      if (v) { var it = v.lines().iterator(); while (it.hasNext()) a.push(String(it.next().getString())); }
      return a.join('\n');
    };
    var click = (p, x, y, shift) => p.containerMenu.clicked(y * 9 + x, 0, shift ? Click.QUICK_MOVE : Click.PICKUP, p);
    var run = function(label, fn) {
      console.info('[场景K3] 开始 ' + label);
      try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    };
    try {
      var p = fresh('LDK3');
      run('首登与命令解析', function() {
        var o = LDTest.online(server); onlinePlayer = o;
        checks['首登第9格为联动菜单'] = LDGui.isMenu(o.getInventory().getItem(8));
        var commands = LDGui.commands(o, 'test-mock-player'), dispatcher = server.getCommands().getDispatcher();
        var ownSource = o.createCommandSourceStack(), elevatedSource = LDGui.commandSource(o);
        var parse = function(c, source, group) {
          var r = dispatcher.parse(c, source), x = r.getContext();
          while (x.getChild() !== null) x = x.getChild();
          var executable = x.getCommand() !== null;
          return {command: c, group: group, permission2: source.hasPermission(2), executable: executable,
            ok: r.getExceptions().isEmpty() && !r.getReader().canRead() && executable,
            remainder: String(r.getReader().getRemaining()), exceptions: String(r.getExceptions())};
        };
        var partyOnly = c => /ftbteams party (invite|leave)/.test(c);
        var parsed = commands.own.filter(c => !partyOnly(c)).map(c => parse(c, ownSource, 'own'));
        commands.elevated.forEach(c => parsed.push(parse(c, elevatedSource, 'elevated')));
        // 只建立命令要求的来源状态，不核模组命令效果。
        var teams = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI').api().getManager();
        teams.createPartyTeam(o, 'LDK3解析', '', Java.loadClass('dev.ftb.mods.ftblibrary.icon.Color4I').WHITE);
        commands.own.filter(partyOnly).forEach(c => parsed.push(parse(c, ownSource, 'own')));
        notes['命令解析'] = parsed;
        checks['25条实际按钮命令可执行且来源正确'] = commands.own.length === 14 && commands.elevated.length === 11 &&
          parsed.length === 25 && parsed.every(r => r.ok) && ownSource.hasPermission(2) === false &&
          commands.own.every(c => !/^execute /.test(c)) &&
          commands.elevated.every(c => String(c).indexOf('execute as test-mock-player at test-mock-player run ') === 0);
        var root = dispatcher.getRoot(), guild = root.getChild('guild');
        checks['menu与guild入口存在且无旧领物聊天命令'] = root.getChild('menu') !== null && guild !== null && guild.getChild('clock') === null && guild.getChild('text') === null;
      });
      run('主页与背包', function() {
        p.getInventory().setItem(0, Item.of('minecraft:diamond', 3));
        p.getInventory().setItem(5, Item.of('lightmanscurrency:coin_copper', 20));
        LDGui.giveMenu(p);
        var before = invText(p), g = open(p, 'main');
        var expected = [[4,0,'player_head'],[0,1,'lime_stained_glass_pane'],[2,1,'compass'],[3,1,'iron_sword'],[4,1,'item_frame'],[5,1,'wither_skeleton_skull'],[6,1,'kubejs:hearth'],[0,2,'light_blue_stained_glass_pane'],[2,2,'ender_chest'],[3,2,'crafting_table'],[4,2,'ender_pearl'],[5,2,'lava_bucket'],[0,3,'yellow_stained_glass_pane'],[2,3,'wheat'],[3,3,'emerald'],[4,3,'lightmanscurrency:terminal'],[0,4,'pink_stained_glass_pane'],[2,4,'white_banner'],[3,4,'book'],[4,4,'writable_book'],[4,5,'barrier']];
        var rows = expected.map(r => ({x:r[0],y:r[1],expected:r[2].indexOf(':') >= 0 ? r[2] : 'minecraft:'+r[2],id:String(item(g,r[0],r[1]).id),name:name(g,r[0],r[1])}));
        var visible = 0;
        for (var y = 0; y < 6; y++) for (var x = 0; x < 9; x++) {
          if (!item(g,x,y).isEmpty() && String(item(g,x,y).id) !== 'minecraft:gray_stained_glass_pane') visible++;
        }
        var log = lore(g,4,4);
        checks['更新记录一格显示最新版且不超20行'] = name(g,4,4) === '更新记录' && log.indexOf(cfg.changelog[0].version + ' ' + cfg.changelog[0].title) === 0 && log.split('\n').length <= 20;
        notes['更新记录'] = log;
        notes['主页可见格数'] = visible;
        checks['主页15个功能加档案关闭和4行名且21格图标全部一致'] = rows.every(r => r.id === r.expected) && visible === 21;
        checks['主页没有钱包和装备强化及快速旅行'] = [1,2,3,4].every(y => [1,2,3,4,5,6,7].every(x => ['钱包','装备强化','快速旅行'].indexOf(name(g,x,y)) < 0));
        checks['内部空白且边框灰玻璃'] = item(g,1,1).isEmpty() && String(item(g,0,0).id) === 'minecraft:gray_stained_glass_pane';
        var profile = lore(g,4,0);
        checks['主页档案含火候体温饮食'] = ['火候','体温','饮食多样'].every(s => profile.indexOf(s) >= 0);
        checks['主页外部模组数据可读'] = profile.indexOf('暂时读不到') < 0 && lore(g,4,2).indexOf('暂时读不到') < 0 && lore(g,2,4).indexOf('暂时读不到') < 0;
        checks['开菜单保留全部背包'] = invText(p) === before;
        click(p,4,0,false);
        checks['真实点击打开档案'] = name(g,4,0) === '我的档案' && lore(g,4,1).indexOf('足迹') >= 0 && name(g,4,4) === '怎么强化';
        checks['档案足迹四维度可读'] = ['下界','末地','暮色森林','地下花园'].every(s => lore(g,4,1).indexOf(s) >= 0) && lore(g,4,1).indexOf('暂时读不到') < 0;
        click(p,0,5,false); click(p,3,1,false);
        checks['主页技能入口独立打开技能页'] = name(g,4,0) === '技能' && name(g,4,2).indexOf('技能平均') >= 0 && name(g,4,4) !== '怎么强化';
        p.doCloseContainer();
        checks['关闭菜单保留背包'] = invText(p) === before;
        notes['主页'] = rows; notes['主页档案'] = profile;
        var challengePage = open(p,'challenge'), calendar = lore(challengePage,6,2);
        checks['挑战页日历含季节中文与今晚'] = /[早仲晚][春夏秋冬]/.test(calendar) && calendar.indexOf('今晚') >= 0;
        notes['挑战页日历'] = calendar;
        p.doCloseContainer();
      });
      run('技能与子页', function() {
        API.getCategory(RL.parse('liandong:mining')).get().getExperience().get().setLevel(p,6); LDSkills.apply(p);
        var g = open(p,'skills'), xs = [1,2,3,4,5,6,7];
        checks['技能七系图标与平均等级存在'] = xs.every(x => !item(g,x,3).isEmpty()) &&
          String(item(g,7,3).id) === 'ars_nouveau:novice_spell_book' && name(g,4,2).indexOf('技能平均') >= 0;
        var mining = name(g,2,3) + '\n' + lore(g,2,3);
        checks['采矿6级显示12%与下级奖励'] = ['Lv.6','挖掘速度 +12%','下一级'].every(s => mining.indexOf(s) >= 0) && mining.indexOf('暂时读不到') < 0;
        var pages = {skills:'技能',orders:'委托',shop:'系统商店 · 买',shop_sell:'系统商店 · 卖',catalyst:'首领催化物',travel:'传送',players:'在线玩家',team:'队伍',claim:'领地',bosses:'首领录',gates:'讨伐门',books:'指南书',calendar:'日历',top:'排行榜',atlas:'图鉴',challenge:'挑战',social:'伙伴与领地'};
        var rendered = [];
        Object.keys(pages).forEach(page => { var a = open(p,page); rendered.push({page:page,title:name(a,4,0),ok:name(a,4,0) === pages[page]}); });
        checks['17子页均能打开且非主页回退'] = rendered.length === 17 && rendered.every(r => r.ok);
        notes['子页标题'] = rendered; notes['采矿技能'] = mining;
        g = open(p,'team'); checks['未组队文案正确'] = name(g,4,1) === '还没组队';
        g = open(p,'claim'); checks['无领地显示0块'] = name(g,4,1) === '已认领 0 块';
        g = open(p,'calendar');
        checks['日历七天名字与今晚说明'] = [1,2,3,4,5,6,7].every(x => /^第 \d+ 天$/.test(name(g,x,1)) && lore(g,x,1).indexOf('今晚') >= 0);
        checks['季节数据可读'] = /[早仲晚][春夏秋冬]/.test(name(g,4,3));
        g = open(p,'top');
        checks['排行榜四栏标题齐全'] = [[1,'火候'],[3,'在线时长'],[5,'击杀'],[7,'死亡']].every(c => name(g,c[0],0) === c[1]);
        checks['排行榜至少显示自己'] = [1,3,5,7].some(x => [1,2,3,4,5].some(y => name(g,x,y).indexOf('LDK3') >= 0));
      });
      run('首页工作台左右键', function() {
        open(p,'main'); click(p,3,2,false);
        var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
        checks['首页左键直接打开工作台容器'] = String(Reg.MENU.getKey(p.containerMenu.getType())) === 'minecraft:crafting';
        var g = open(p,'main');
        p.containerMenu.clicked(2 * 9 + 3, 1, Click.PICKUP, p);
        checks['首页右键打开随身工具页'] = name(g,4,0) === '随身工具';
        click(p,0,5,false);
        checks['随身工具返回主页'] = name(g,4,0) === '我的档案';
        p.doCloseContainer();
      });
      run('分区入口与返回', function() {
        var g = open(p,'atlas'); click(p,2,2,false);
        checks['图鉴点击收藏打开收藏页'] = name(g,4,0) === '收藏';
        click(p,0,5,false);
        checks['收藏返回图鉴'] = name(g,4,0) === '图鉴';
        g = open(p,'challenge'); click(p,3,2,false);
        checks['挑战点击讨伐门打开讨伐门页'] = name(g,4,0) === '讨伐门';
        var routes = {museum:'图鉴',bosses:'挑战',epoch:'挑战',calendar:'挑战',players:'伙伴与领地',team:'伙伴与领地',claim:'伙伴与领地',top:'伙伴与领地'};
        Object.keys(routes).forEach(function(page) {
          g = open(p,page); click(p,0,5,false);
          checks[page + '返回所属分区'] = name(g,4,0) === routes[page];
        });
        [['atlas',4,1,'图鉴'],['challenge',5,1,'挑战'],['social',2,4,'伙伴与领地'],['hearth',6,1,'心火炉']].forEach(function(r) {
          g = open(p,'main'); click(p,r[1],r[2],false);
          checks['首页点击打开' + r[3]] = name(g,4,0) === r[3];
          click(p,0,5,false);
          checks[r[3] + '返回主页'] = name(g,4,0) === '我的档案';
        });
        p.doCloseContainer();
      });
      run('档案读取实际穿戴和快捷栏', function() {
        var q = fresh('LDK3Gear'), ES = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
        q.getInventory().clearContent();
        q.setItemSlot(ES.CHEST, Item.of('minecraft:iron_chestplate'));
        q.getInventory().setItem(0, Item.of('minecraft:iron_sword').withCustomName(Text.of('档案测试剑')));
        LDGui.giveMenu(q); q.getInventory().selected = 8;
        var before = invText(q), g = open(q,'profile');
        checks['主手为菜单仍显示铁胸甲和快捷栏剑'] = LDGui.isMenu(q.getMainHandItem()) &&
          String(item(g,2,3).id) === 'minecraft:iron_chestplate' && String(item(g,5,3).id) === 'minecraft:iron_sword';
        checks['胸甲与剑显示淬炼0和下一档料费'] = [2,5].every(x => ['淬炼 +0','下一级要','每次手续费 2 铜'].every(s => lore(g,x,3).indexOf(s) >= 0));
        checks['装备原名保留且开档案不动库存'] = name(g,5,3) === '档案测试剑' && invText(q) === before && String(q.getItemBySlot(ES.CHEST).id) === 'minecraft:iron_chestplate';
        checks['空装备槽有明确提示'] = name(g,1,3) === '没穿头盔' && name(g,3,3) === '没穿护腿' && name(g,4,3) === '没穿靴子';
        var Key = Java.loadClass('net.minecraft.resources.ResourceKey'), Registries = Java.loadClass('net.minecraft.core.registries.Registries');
        var EH = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper'), Mutable = Java.loadClass('net.minecraft.world.item.enchantment.ItemEnchantments$Mutable');
        var holder = server.registryAccess().registryOrThrow(Registries.ENCHANTMENT)
          .getHolderOrThrow(Key.create(Registries.ENCHANTMENT, RL.parse('liandong:quench_weapon')));
        p.doCloseContainer(); q.doCloseContainer();
        var sword = q.getInventory().getItem(0), m = new Mutable(sword.getEnchantments());
        m.set(holder, 6); EH.setEnchantments(sword, m.toImmutable());
        g = open(q,'profile');
        checks['非零淬炼等级对应下一档材料手续费且保留附魔'] = lore(g,5,3).indexOf('淬炼 +6') >= 0 && lore(g,5,3).indexOf('每次手续费 25 铜') >= 0 && item(g,5,3).getEnchantments().getLevel(holder) === 6;
        notes['档案胸甲'] = lore(g,2,3); notes['档案武器'] = lore(g,5,3);
        q.doCloseContainer(); m = new Mutable(sword.getEnchantments()); m.set(holder, 10); EH.setEnchantments(sword, m.toImmutable());
        g = open(q,'profile');
        checks['满级装备不再提示下一级材料或费用'] = lore(g,5,3).indexOf('已满 +10') >= 0 && lore(g,5,3).indexOf('下一级要') < 0 && lore(g,5,3).indexOf('手续费') < 0;
        q.doCloseContainer(); q.getInventory().setItem(0, Item.of('minecraft:air')); g = open(q,'profile');
        checks['快捷栏没有武器显示提示'] = name(g,6,3) === '快捷栏里没有武器';
      });
      run('系统交易与每日额度', function() {
        var q = fresh('LDK3Shop');
        q.getInventory().setItem(0,Item.of('lightmanscurrency:coin_copper',20));
        tx(q,'sysbuy','glass');
        checks['20铜买16玻璃剩12铜'] = count(q,'minecraft:glass') === 16 && balance(q) === 12;
        var r = LDShop.getLedger().players[String(q.uuid)];
        checks['购买不占订单额度'] = r.orders === 0 && r.earned === 0;
        var seller = fresh('LDK3Seller'), today = LDShop.today(), flesh = LDShop.cfg.system.sell.flesh, trades = 6;
        LDShop.getLedger().market = {day: today, s: {}};
        var left = (trades + 2) * Number(flesh.count);
        for (var i=0;left>0;i++) { var size = Math.min(64,left); seller.getInventory().setItem(i,Item.of(flesh.item,size)); left-=size; }
        var earned = 0, last = Infinity, falling = true;
        for (var n=0;n<trades;n++) {
          var quote = LDShop.price('flesh',today);
          falling = falling && quote <= last; last = quote; earned += quote;
          tx(seller,'syssell','flesh');
        }
        var rec = LDShop.getLedger().players[String(seller.uuid)];
        checks['连续收购按现价到账且价格不升'] = balance(seller) === earned && falling && count(seller,flesh.item) === 2 * Number(flesh.count);
        checks['收购不占订单额度'] = rec.orders === 0 && rec.earned === 0;
        var orderKey = LDShop.todayOrders(seller)[0], order = LDShop.cfg.orders[orderKey];
        seller.getInventory().setItem(35,Item.of(order.item,order.count));
        tx(seller,'sell',orderKey); rec=LDShop.getLedger().players[String(seller.uuid)];
        checks['收购后订单仍可成交'] = rec.orders === 1 && rec.earned > 0;
        var date = Java.loadClass('java.time.LocalDate').parse(today).plusDays(1).toString();
        tx(seller,'syssell','flesh',String(date)); rec=LDShop.getLedger().players[String(seller.uuid)];
        checks['跨日订单额度重置'] = rec.day === String(date) && rec.orders === 0 && rec.earned === 0;
        var settled = balance(seller);
        LDShop.recover(seller);
        checks['成交日志完成且恢复不重复给钱'] = !LDShop.getLedger().pending[String(seller.uuid)] && balance(seller) === settled;
        var buyPage = open(q,'shop');
        checks['买页显示实际余额且没有执行提示'] = name(buyPage,2,5) === '身上 12 铜' && lore(buyPage,2,5) === '';
        click(q,7,5,false);
        checks['卖页显示同一实际余额'] = name(q.containerMenu.data,2,5) === '身上 12 铜';
      });
      run('交易失败保持原物品', function() {
        var q=fresh('LDK3Rejected'); q.getInventory().setItem(0,Item.of('lightmanscurrency:coin_copper',7));
        var before=invText(q), msg=''; try {tx(q,'sysbuy','glass');} catch(err) {msg=String(err);}
        checks['余额不足无物品变化'] = msg.indexOf('实体币不足')>=0 && before===invText(q);
        for(var i=0;i<36;i++)q.getInventory().setItem(i,Item.of('minecraft:cobblestone',64));
        q.getInventory().setItem(0,Item.of('lightmanscurrency:coin_iron',1)); before=invText(q);msg='';
        try{tx(q,'sysbuy','glass');}catch(err){msg=String(err);}
        checks['满背包拒绝且不扣钱'] = msg.indexOf('空间不足')>=0 && before===invText(q);
        q.getInventory().clearContent();q.getInventory().setItem(0,Item.of('minecraft:rotten_flesh',32).withCustomName(Text.of('纪念物')));before=invText(q);msg='';
        try{tx(q,'syssell','flesh');}catch(err){msg=String(err);}
        checks['改名物品不会被系统收购'] = msg.indexOf('物品不足')>=0 && before===invText(q);
      });
      run('首领击杀显示', function() {
        var S=Java.loadClass('net.minecraft.stats.Stats'), R=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
        p.getStats().add(S.ENTITY_KILLED.get(R.ENTITY_TYPE.get(RL.parse(cfg.bosses[0]))),1);
        var g=open(p,'bosses');
        checks['首领录27格存在'] = cfg.bosses.every((b,i)=>!item(g,1+i%7,1+Math.floor(i/7)).isEmpty());
        checks['击败首领后图标与次数更新'] = String(item(g,1,1).id)==='minecraft:wither_skeleton_skull' && lore(g,1,1)==='击败 1 次';
        var unseenLore = lore(g,2,1);
        checks['未打首领显示问号骷髅与建议等级'] = String(item(g,2,1).id)==='minecraft:skeleton_skull' && name(g,2,1)==='？？？' &&
          (unseenLore.indexOf('建议 Lv') === 0 || unseenLore === '还没打过');
        checks['首领录有讨伐门入口'] = name(g,7,5) === '讨伐门';
        click(p,7,5,false);
        checks['点击首领录打开讨伐门子页'] = name(g,4,0) === '讨伐门';
        // T16 起新门译名在 lang_override 的 liandong 命名空间，与 lang 平表合并后才是客户端实际语言表。
        var zh = JSON.parse(String(JsonIO.readString('kubejs/assets/liandong/lang/zh_cn.json')));
        var zhOverride = JSON.parse(String(JsonIO.readString('kubejs/assets/liandong/lang_override/zh_cn.json'))).liandong;
        Object.keys(zhOverride).forEach(k => { zh[k] = zhOverride[k]; });
        var gateRows = cfg.gates.map(function(id,i) {
          var x = 1 + i % 7, y = 1 + Math.floor(i/7), key = id.replace(':','.'), text = lore(g,x,y);
          var native = Item.of('gateways:gate_pearl[gateways:gateway="' + id + '"]');
          var recipe = JSON.parse(String(JsonIO.readString('kubejs/data/liandong/recipe/gateways/' + id.split(':')[1] + '.json')));
          var pattern = recipe.pattern.join('');
          var readable = Object.keys(recipe.key).every(k => text.indexOf(Item.of(recipe.key[k].item).getHoverName().getString() + ' ×' + (pattern.split(k).length - 1)) >= 0);
          return {id:id,name:name(g,x,y),zh:zh[key],lore:text,
            ok:String(item(g,x,y).id) === 'gateways:gate_pearl' && name(g,x,y) === String(native.getHoverName().getString()) && !item(g,x,y).has(Components.CUSTOM_NAME),
            readable:readable && text.indexOf('钥匙：') >= 0 && text.indexOf('在工作台做') >= 0 && text.indexOf('暂时读不到') < 0};
        });
        checks['十三门保留模组原名与门组件且中文翻译齐全'] = gateRows.length === 13 && gateRows.every(r => r.ok && typeof r.zh === 'string' && /[\u4e00-\u9fff]/.test(r.zh));
        checks['十三门钥匙全部材料与数量可读'] = gateRows.every(r => r.readable);
        notes['讨伐门'] = gateRows;
        click(p,0,5,false);
        checks['讨伐门返回首领录'] = name(g,4,0) === '首领录';
      });
      run('指南书领取与防重复', function() {
        var i=cfg.books.findIndex(b=>!!b.give), b=cfg.books[i], g=open(p,'books');
        var before=count(p,b.give);click(p,1+i%7,1+Math.floor(i/7),false);
        checks['点击笔记本真实领取一本'] = count(p,b.give)===before+1;
        click(p,1+i%7,1+Math.floor(i/7),false);
        checks['重复点击不会多给且有提示'] = count(p,b.give)===before+1 && lore(g,4,5).indexOf('背包里已经有了')>=0;
      });
      run('传送合页空列表', function() {
        var g=open(p,'travel');
        checks['没有石碑显示空列表及点亮方法'] = name(g,4,3)==='还没有点亮的传送石碑' && lore(g,4,3).indexOf('右键点亮') >= 0;
        checks['传送页四个入口存在且家管理合并'] = [[2,'我的家'],[4,'出生点'],[5,'回到上一个位置'],[6,'随机远行']].every(r => name(g,r[0],1) === r[1]) && item(g,3,1).isEmpty();
      });
      run('传送页实际激活石碑列表', function() {
        // 复用公用完整连接夹具；只核我方列表，不执行模组传送。
        if (!onlinePlayer) throw Error('首轮完整连接玩家未创建');
        var WS = Java.loadClass('net.blay09.mods.waystones.api.WaystonesAPI');
        var Style = Java.loadClass('net.blay09.mods.waystones.api.WaystoneStyle');
        var BP = Java.loadClass('net.minecraft.core.BlockPos'), pos = new BP(12,200,12);
        var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
        world.setBlockAndUpdate(pos.below(), Blocks.STONE.defaultBlockState());
        var placed = WS.placeWaystone(world, pos, new Style(RL.parse('waystones:waystone')));
        if (!placed.isPresent()) throw Error('临时场景石碑未放置');
        var stone = placed.get(); WS.activateWaystone(onlinePlayer,stone);
        var g = open(onlinePlayer,'travel');
        checks['实际激活石碑出现在操作按钮下方'] = String(item(g,1,2).id) === 'waystones:waystone' &&
          name(g,1,2) === (String(stone.getName().getString()) || '无名石碑') && lore(g,1,2).indexOf('12, 200, 12') >= 0;
        checks['石碑列表不挤占四个传送入口'] = [[2,'我的家'],[4,'出生点'],[5,'回到上一个位置'],[6,'随机远行']].every(r => name(g,r[0],1) === r[1]) && item(g,3,1).isEmpty();
        notes['石碑列表首格'] = {name:name(g,1,2),lore:lore(g,1,2)};
      });
      checks['场景执行完成']=true;
    }catch(err){error=String(err);}
    finally{
      tracked.forEach(p=>{try{if(p.containerMenu!==p.inventoryMenu)p.doCloseContainer();}catch(err){notes['关屏清理']=String(err);}});
      var left=LDTest.cleanup(server);if(left.length)notes['夹具清理']=left;
    }
    JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});
    return 1;
  }))));
