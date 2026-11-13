// PHASES: setup,wait:4,ready,wait:2,offline
// 离线读取能力探针；仅隔离玩家夹具，进阶记录和经验是受控准备，不代表真实晋升。
// 原生 load 可能触发模组加载事件；本探针不构成生产只读承诺。
var P15COffline = {checks:{}, notes:{}};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(src => src.hasPermission(2)).executes(ctx => {
    var s=P15COffline, server=ctx.source.server, phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String')));
    var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag'), Resource=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
    var error='';
    function hashPath(relative) {
      try {
        var file=server.getWorldPath(Resource.ROOT).resolve(relative).toFile();
        if (!file.exists()) return {exists:false};
        var Files=Java.loadClass('com.google.common.io.Files'), Hash=Java.loadClass('com.google.common.hash.Hashing');
        return {exists:true,sha256:String(Files.hash(file,Hash.sha256()))};
      } catch (err) { return {error:String(err)}; }
    }
    function fileSnapshot(id) {
      var paths=['playerdata/'+id+'.dat','playerdata/'+id+'.dat_old','stats/'+id+'.json','advancements/'+id+'.json',
        'data/puffish_skills.dat','data/liandong_economy.0.json','data/liandong_economy.1.json','data/liandong_economy.initialized.json'];
      var out={}; paths.forEach(path => out[path]=hashPath(path)); return out;
    }
    function allHashesAvailable(rows) { return Object.keys(rows).every(k => !rows[k].error && (!rows[k].exists || !!rows[k].sha256)); }
    function onlineIds(list) {
      var ids=[], iter=list.getPlayers().iterator();
      while (iter.hasNext()) ids.push(String(iter.next().uuid));
      return ids.sort().join(',');
    }
    function skillData() {
      try {
        var data=Java.loadClass('net.puffish.skillsmod.server.data.ServerData').getOrCreate(server);
        return {ok:true, value:String(data['save(net.minecraft.nbt.CompoundTag,net.minecraft.core.HolderLookup$Provider)'](new NBT(),server.registryAccess()))};
      } catch (err) { return {ok:false,error:String(err)}; }
    }
    try {
      if (phase==='setup') {
        s.player=LDTest.online(server,{stayInWorld:true});
        s.checks['隔离真实服务端玩家在线']=server.getPlayerList().getPlayers().contains(s.player);
      } else if (phase==='ready') {
        var p=LDTest.relogin(server,s.player); s.player=p;
        p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
        var rec=new NBT(); rec.putInt('version',LDLevel.cfg.civilization.version); rec.putInt('stage',0); rec.putInt('verified_max',0);
        p.persistentData.put('ld_civilization',rec); p.persistentData.putInt('ld_growth_version',LDLevel.cfg.growth.version);
        var stage0=Number(LDLevel.stage(p));
        s.checks['安身夹具迁移和规则版本已就绪']=!!LDLevel.snapshot.ready && p.persistentData.getInt('ld_migration_version')===LDLevel.cfg.migration.version && p.persistentData.getInt('ld_growth_version')===LDLevel.cfg.growth.version;
        s.checks['准备玩家为真实在线生存']=server.getPlayerList().getPlayers().contains(p) && String(p.gameMode.getGameModeForPlayer())==='SURVIVAL';
        var list0=server.getPlayerList(), profile0=p.getGameProfile(), id0=String(p.uuid);
        list0.remove(p);
        var ids0=onlineIds(list0), before0=fileSnapshot(id0), skill0=skillData(), ledger0=JSON.stringify(LDShop.getLedger());
        var SP0=Java.loadClass('net.minecraft.server.level.ServerPlayer'), CI0=Java.loadClass('net.minecraft.server.level.ClientInformation');
        var shadow0=new SP0(server,server.overworld(),profile0,CI0.createDefault()), loaded0=list0.load(shadow0);
        var offline0=Number(LDLevel.stage(shadow0)), after0=fileSnapshot(id0);
        s.checks['真实下线安身档原生读取与在线一致']=stage0===0 && !!loaded0 && loaded0.isPresent() && offline0===0 && shadow0.persistentData.getCompound('ld_civilization').getInt('version')===LDLevel.cfg.civilization.version;
        s.checks['安身影子无连接且在线身份未变']=shadow0.connection===null && !list0.getPlayer(profile0.getId()) && onlineIds(list0)===ids0;
        var skill0After=skillData();
        s.checks['安身读取未改技能与账本']=skill0.ok && skill0After.ok && skill0.value===skill0After.value && JSON.stringify(LDShop.getLedger())===ledger0;
        if (!skill0.ok || !skill0After.ok) s.notes['安身技能序列化异常']={before:skill0.error,after:skill0After.error};
        s.checks['安身读取前后实际文件SHA256一致']=allHashesAvailable(before0) && allHashesAvailable(after0) && !!before0['playerdata/'+id0+'.dat'].exists && JSON.stringify(before0)===JSON.stringify(after0);
        s.notes['安身档文件SHA256']={before:before0,after:after0};
        s.player=LDTest.online(server,{stayInWorld:true});
      } else if (phase==='offline') {
        var p=LDTest.relogin(server,s.player); s.player=p;
        p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
        var rec1=new NBT(); rec1.putInt('version',LDLevel.cfg.civilization.version); rec1.putInt('stage',1); rec1.putInt('verified_max',1);
        p.persistentData.put('ld_civilization',rec1); p.persistentData.putInt('ld_growth_version',LDLevel.cfg.growth.version);
        p.persistentData.putLong('ld_growth_retained_xp',LDLevel.requiredXp(LDLevel.cfg.stages[1]));
        s.checks['开拓夹具迁移和规则版本已就绪']=!!LDLevel.snapshot.ready && p.persistentData.getInt('ld_migration_version')===LDLevel.cfg.migration.version && p.persistentData.getInt('ld_growth_version')===LDLevel.cfg.growth.version;
        s.profile=p.getGameProfile(); s.id=String(p.uuid); s.onlineStage=Number(LDLevel.stage(p));
        s.checks['开拓资格在线权威算法对照']=s.onlineStage===1;
        s.notes['资格准备']='两位隔离玩家均仅夹具注入有效阶上限与等级经验；没有签发真实晋升凭证。';
        var list=server.getPlayerList(), countBefore=Number(list.getPlayers().size());
        list.remove(p); // 对真实在线夹具执行原生退出和保存；绝不能对影子调用 remove。
        var countOffline=Number(list.getPlayers().size());
        s.checks['玩家原生退出且在线列表移除']=!list.getPlayer(s.profile.getId()) && countOffline===countBefore-1;
        var idsOffline=onlineIds(list);
        var before=fileSnapshot(s.id); s.notes['下线保存后文件SHA256']=before;
        s.checks['已下线档案及哈希可读取']=allHashesAvailable(before) && !!before['playerdata/'+s.id+'.dat'].exists;
        var skillBefore=skillData(), ledgerBefore=JSON.stringify(LDShop.getLedger());
        var SP=Java.loadClass('net.minecraft.server.level.ServerPlayer'), CI=Java.loadClass('net.minecraft.server.level.ClientInformation');
        var shadow=new SP(server,server.overworld(),s.profile,CI.createDefault());
        s.checks['影子没有连接']=shadow.connection===null;
        var beforeLoadOnline=Number(list.getPlayers().size());
        var loaded=list.load(shadow);
        var recorded=shadow.persistentData.getCompound('ld_civilization');
        var tagBefore=String(shadow.persistentData), result=Number(LDLevel.stage(shadow));
        var tagAfter=String(shadow.persistentData), skillAfter=skillData(), ledgerAfter=JSON.stringify(LDShop.getLedger());
        var after=fileSnapshot(s.id);
        s.checks['影子未注册在线且列表身份未变']=!list.getPlayer(s.profile.getId()) && Number(list.getPlayers().size())===countOffline && beforeLoadOnline===countOffline && onlineIds(list)===idsOffline;
        s.checks['原生读取开拓与在线同权威算法一致']=!!loaded && loaded.isPresent() && recorded.getInt('stage')===1 && result===s.onlineStage && result===1;
        s.checks['读取未改影子持久NBT']=tagBefore===tagAfter;
        s.checks['读取未改技能数据序列化内容']=skillBefore.ok && skillAfter.ok && skillBefore.value===skillAfter.value;
        if (!skillBefore.ok || !skillAfter.ok) s.notes['开拓技能序列化异常']={before:skillBefore.error,after:skillAfter.error};
        s.checks['读取未改内存账本']=ledgerBefore===ledgerAfter;
        s.checks['读取前后实际文件SHA256一致']=allHashesAvailable(before) && allHashesAvailable(after) && JSON.stringify(before)===JSON.stringify(after);
        s.notes['读取后文件SHA256']=after;
        var oldVersion=recorded.getInt('version'), oldStage=recorded.getInt('stage'), oldMax=recorded.getInt('verified_max');
        recorded.putInt('stage',0); recorded.putInt('verified_max',0); shadow.persistentData.put('ld_civilization',recorded);
        s.checks['影子内存安身对照']=Number(LDLevel.stage(shadow))===0;
        recorded.putInt('stage',1); recorded.putInt('verified_max',1); recorded.putInt('version',oldVersion+100); shadow.persistentData.put('ld_civilization',recorded);
        s.checks['未知文明版本权威算法返回零']=Number(LDLevel.stage(shadow))===0;
        recorded.remove('version'); shadow.persistentData.put('ld_civilization',recorded);
        s.checks['未就绪文明版本权威算法返回零']=Number(LDLevel.stage(shadow))===0;
        recorded.putInt('version',oldVersion); recorded.putInt('stage',oldStage); recorded.putInt('verified_max',oldMax); shadow.persistentData.put('ld_civilization',recorded);
        var growth=shadow.persistentData.getInt('ld_growth_version'); shadow.persistentData.putInt('ld_growth_version',growth+100);
        var futureGrowth=Number(LDLevel.stage(shadow)); shadow.persistentData.putInt('ld_growth_version',growth);
        s.checks['未来成长版本不能仅靠stage识别']=futureGrowth===1;
        s.notes['未知与未就绪边界']={unknownCivilizationStage:0,futureGrowthRawStage:futureGrowth,warning:'阶段0含未知文明版本；LDLevel.stage自身不核成长版本。安全调用方须独立验证版本和就绪，未知即拒绝，不能把0误认安身。所有反例仅影子内存变更。'};
        s.notes['限制']='退出前技能已有准备；同步窗口未发生并发登录。影子构造仍创建玩家列表私有统计/进度缓存并注册进度监听，LDLevel.stage可能填充技能和进度缓存。禁止用于生产；影子未配置连接、探针未主动发包，未调用影子保存或玩家列表移除；没有对所有模组广播抓包。';
      } else throw Error('未知阶段 '+phase);
    } catch (err) { error=String(err); s.notes[phase+'异常']=error; }
    if (phase==='offline' || error) {
      try { s.notes['夹具清理']=LDTest.cleanup(server); } catch (cleanupError) { s.notes['夹具清理异常']=String(cleanupError); }
    }
    JsonIO.write('kubejs/exported/scenario.json',{checks:s.checks,notes:s.notes,error:error});
    return 1;
  }))));
