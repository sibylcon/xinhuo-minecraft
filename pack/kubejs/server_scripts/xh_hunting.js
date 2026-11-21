// XH6：猎场权限与来源隔离；区域边界只由兼容模组配置提供。
var XHHunting = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hunting.json')));
  var Regions = Java.loadClass('cn.xinhuo.region.RegionRules');
  var Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Mob = Java.loadClass('net.minecraft.world.entity.Mob');
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
  var EntityTypes = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ENTITY_TYPE;
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var ResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey');
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
  var SpawnerData = Java.loadClass('net.minecraft.world.level.biome.MobSpawnSettings$SpawnerData');
  var LootrBlock = Java.loadClass('noobanidus.mods.lootr.common.api.data.blockentity.ILootrBlockEntity');
  var TriState = Java.loadClass('net.neoforged.neoforge.common.util.TriState');
  var PlacementResult = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobSpawnEvent$SpawnPlacementCheck$Result');
  var BlockPos = Java.loadClass('net.minecraft.core.BlockPos');
  var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
  var BedBlock = Java.loadClass('net.minecraft.world.level.block.BedBlock');
  var MobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
  var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
  var Height = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
  var ChunkPos = Java.loadClass('net.minecraft.world.level.ChunkPos');
  var mark = 'xh6_hunting_drop_v1';
  var CAMP_PREFIX = 'liandong_hunting_camp_v2_';
  var campCache = {}, warming = {}, blockedCamps = {};
  var structureChests = {'minecraft:chests/ruined_portal': true, 'minecraft:chests/pillager_outpost': true};
  function inDimension(level) { return !!level && String(level.dimension) === cfg.dimension; }
  function findHuntingLevel(server) {
    var found = null;
    if (!server) return null;
    server.getAllLevels().forEach(lv => { if (inDimension(lv)) found = lv; });
    return found;
  }
  function campChunks(x, z) {
    var keys = {}, list = [];
    for (var dx = -5; dx <= 5; dx += 5) {
      for (var dz = -5; dz <= 5; dz += 5) {
        var cx = (x + dx) >> 4, cz = (z + dz) >> 4, k = cx + ',' + cz;
        if (!keys[k]) { keys[k] = true; list.push({cx: cx, cz: cz}); }
      }
    }
    return list;
  }
  function releaseWarm(level, id) {
    var ticket = warming[id];
    if (!ticket) return;
    ticket.forEach(c => {
      try { level.getChunkSource()['updateChunkForced(net.minecraft.world.level.ChunkPos,boolean)'](new ChunkPos(c.cx, c.cz), false); }
      catch (err) {}
    });
    delete warming[id];
  }
  function startWarm(level, id, x, z) {
    if (warming[id]) return;
    var chunks = campChunks(x, z);
    chunks.forEach(c => {
      try { level.getChunkSource()['updateChunkForced(net.minecraft.world.level.ChunkPos,boolean)'](new ChunkPos(c.cx, c.cz), true); }
      catch (err) {}
    });
    warming[id] = chunks;
  }
  function buildCamp(level, cx, cz, id) {
    var rawY = Number(level.getHeight(Height.MOTION_BLOCKING_NO_LEAVES, cx, cz));
    var minY = Number(level.getSeaLevel()) + 1;
    var safeY = Math.max(minY, Math.min(220, rawY));
    // 先看完整施工体积：有容器或人工方块时整座营地停建，不能覆盖既有设施。
    var blockRegistry = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').BLOCK;
    for (var px = -4; px <= 4; px++) for (var pz = -4; pz <= 4; pz++) for (var py = -1; py <= 5; py++) {
      var probe = new BlockPos(cx + px, safeY + py, cz + pz), state = level.getBlockState(probe);
      if (state.isAir()) continue;
      var bid = String(blockRegistry.getKey(state.getBlock()));
      if (level.getBlockEntity(probe) || !/^minecraft:(?:water|lava|stone|deepslate|tuff|granite|diorite|andesite|calcite|dirt|coarse_dirt|rooted_dirt|grass_block|podzol|mycelium|mud|clay|sand|red_sand|gravel|snow|snow_block|ice|packed_ice|blue_ice|moss_block|moss_carpet|short_grass|tall_grass|fern|large_fern|dead_bush|vine|seagrass|tall_seagrass|kelp|kelp_plant|dandelion|poppy|blue_orchid|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|sunflower|lilac|rose_bush|peony|sugar_cane|lily_pad|cactus|pumpkin|melon|[a-z_]+_sapling|[a-z_]+_tulip|[a-z_]+_ore|[a-z_]+_leaves|[a-z_]+_log|[a-z_]+_wood|[a-z_]+_flower|[a-z_]+_mushroom)$/.test(bid)) {
        blockedCamps[id] = '营地附近已有建筑或设施，请联系维护者查看';
        console.warn('[猎场] 保留营地位置原方块 ' + id + ' ' + probe + ' ' + bid);
        return null;
      }
    }
    var stone = Blocks.STONE_BRICKS.defaultBlockState();
    var mossy = Blocks.MOSSY_STONE_BRICKS.defaultBlockState();
    var slate = Blocks.POLISHED_DEEPSLATE.defaultBlockState();
    var cobble = Blocks.COBBLESTONE.defaultBlockState();
    var wall = Blocks.STONE_BRICK_WALL.defaultBlockState();
    var log = Blocks.SPRUCE_LOG.defaultBlockState();
    var lantern = Blocks.LANTERN.defaultBlockState();
    var campfire = Blocks.CAMPFIRE.defaultBlockState();
    var air = Blocks.AIR.defaultBlockState();
    for (var dx = -4; dx <= 4; dx++) {
      for (var dz = -4; dz <= 4; dz++) {
        var bx = cx + dx, bz = cz + dz;
        var edge = Math.abs(dx) === 4 || Math.abs(dz) === 4;
        var center = Math.abs(dx) <= 1 && Math.abs(dz) <= 1;
        var floorState = edge ? slate : (center ? mossy : stone);
        level.setBlock(new BlockPos(bx, safeY - 1, bz), floorState, 3);
        for (var down = 2; down <= 16; down++) {
          var support = new BlockPos(bx, safeY - down, bz);
          if (level.getBlockState(support).isSolid()) break;
          level.setBlock(support, cobble, 3);
        }
        for (var up = 0; up <= 5; up++) {
          var clearPos = new BlockPos(bx, safeY + up, bz);
          if (!level.getBlockState(clearPos).isAir()) level.setBlock(clearPos, air, 3);
        }
        var corner = Math.abs(dx) === 4 && Math.abs(dz) === 4;
        var opening = (Math.abs(dx) === 4 && Math.abs(dz) <= 1) || (Math.abs(dz) === 4 && Math.abs(dx) <= 1);
        if (corner) {
          level.setBlock(new BlockPos(bx, safeY, bz), log, 3);
          level.setBlock(new BlockPos(bx, safeY + 1, bz), log, 3);
          level.setBlock(new BlockPos(bx, safeY + 2, bz), wall, 3);
          level.setBlock(new BlockPos(bx, safeY + 3, bz), lantern, 3);
        } else if (edge && !opening) {
          level.setBlock(new BlockPos(bx, safeY, bz), wall, 3);
        }
      }
    }
    level.setBlock(new BlockPos(cx + 2, safeY, cz + 2), campfire, 3);
    level.setBlock(new BlockPos(cx - 2, safeY, cz - 2), campfire, 3);
    level.setBlock(new BlockPos(cx + 2, safeY, cz - 2), Blocks.LODESTONE.defaultBlockState(), 3);
    level.setBlock(new BlockPos(cx - 2, safeY, cz + 2), Blocks.ANVIL.defaultBlockState(), 3);
    level.setBlock(new BlockPos(cx - 3, safeY, cz + 2), Blocks.FURNACE.defaultBlockState(), 3);
    level.setBlock(new BlockPos(cx - 3, safeY, cz - 2), Blocks.OAK_SIGN.defaultBlockState(), 3);
    var caption = JSON.stringify({text:'§b✦ 薪火归途石碑 §7（右键免费返回主城圣殿）'}).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    level.getServer().runCommandSilent('execute in ' + cfg.dimension + ' run summon minecraft:text_display ' + (cx + 2.5) + ' ' + (safeY + 2.5) + ' ' + (cz - 1.5) +
      ' {billboard:"center",alignment:"center",Tags:["xh_hunting_return"],text:\'' + caption + '\'}');
    var index = Number(id.substring('hunting_'.length)) - 1;
    var hints = ['古原前哨 · 清扫亡灵，搜寻补给','迷雾幽林 · 留意林间冷箭','赤岩裂谷 · 留心邪术与烈焰',
      '瘴泽遗城 · 备好抗毒汤药','北：霜弩遗迹 / 南：瘴箭遗迹 / 东 600 格：暮色采集带',
      '重甲荒原 · 利刃破甲','烬界禁地 · 小心余烬中的强敌'];
    var board = JSON.stringify({text:'§e悬赏木牌\n§7' + hints[index]}).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    level.getServer().runCommandSilent('execute in ' + cfg.dimension + ' run summon minecraft:text_display ' + (cx - 2.5) + ' ' + (safeY + 2.3) + ' ' + (cz - 1.5) +
      ' {billboard:"center",alignment:"center",Tags:["xh_hunting_board"],text:\'' + board + '\'}');
    var r = Number(cfg.safe_radius);
    [[r, 0], [-r, 0], [0, r], [0, -r]].forEach(off => {
      var mx = cx + off[0], mz = cz + off[1];
      if (!level.getChunkSource().getChunkNow(mx >> 4, mz >> 4)) return;
      var my = Math.max(minY, Math.min(220, Number(level.getHeight(Height.MOTION_BLOCKING_NO_LEAVES, mx, mz))));
      level.setBlock(new BlockPos(mx, my - 1, mz), slate, 3);
      level.setBlock(new BlockPos(mx, my, mz), wall, 3);
      level.setBlock(new BlockPos(mx, my + 1, mz), wall, 3);
      level.setBlock(new BlockPos(mx, my + 2, mz), lantern, 3);
    });
    return safeY;
  }
  function storedCampY(level, id) {
    if (campCache[id] !== undefined) return campCache[id];
    var pdata = level.getServer().persistentData, key = CAMP_PREFIX + id;
    if (!pdata.contains(key)) return null;
    var y = Number(pdata.getInt(key));
    if (Number.isSafeInteger(y) && y >= level.getMinBuildHeight() + 1 && y + 1 < level.getMaxBuildHeight()) {
      campCache[id] = y;
      return y;
    }
    return null;
  }
  function ensureCamp(level, id) {
    if (!inDimension(level)) return null;
    if (blockedCamps[id]) return null;
    var home = landing(id);
    if (!home) return null;
    var saved = storedCampY(level, id);
    if (saved !== null) { releaseWarm(level, id); return saved; }
    var chunks = campChunks(Number(home.x), Number(home.z));
    var ready = chunks.every(c => !!level.getChunkSource().getChunkNow(c.cx, c.cz));
    if (ready) {
      var safeY = buildCamp(level, Number(home.x), Number(home.z), id);
      if (safeY === null) { releaseWarm(level,id); return null; }
      level.getServer().persistentData.putInt(CAMP_PREFIX + id, safeY);
      campCache[id] = safeY;
      releaseWarm(level, id);
      return safeY;
    }
    startWarm(level, id, Number(home.x), Number(home.z));
    return null;
  }
  function requireLandingY(level, id) {
    var y = ensureCamp(level, id);
    if (blockedCamps[id]) throw Error(blockedCamps[id]);
    if (y === null) throw Error('猎场前哨营地准备中，请稍后再试');
    return y;
  }
  function warmAllCamps(server) {
    var level = findHuntingLevel(server);
    if (!level) return;
    // 首区先预热；其余只在报价或玩家靠近时创建，避免空服同时生成七处地形。
    if (campCache.hunting_1 === undefined) ensureCamp(level, 'hunting_1');
    Object.keys(warming).forEach(id => { if (campCache[id] === undefined) ensureCamp(level, id); });
  }
  function area(level, pos) {
    if (!inDimension(level)) return null;
    var v = Regions.regionAt(level, pos); if (!v) return null;
    var id = String(v.getString('region')), rule = cfg.regions[id];
    return rule ? {id:id, tier:String(v.getString('tier')), rule:rule} : null;
  }
  function position(entity) { return entity ? area(entity.level, entity.blockPosition()) : null; }
  function sector(region, pos) {
    if (!region || !region.rule.sectors) return null;
    // AT1：可选采集带以小矩形优先匹配；未配置X界的旧南北路线仍按原Z界。
    return region.rule.sectors.filter(row =>
      Number(pos.z) >= row.min_z && Number(pos.z) <= row.max_z &&
      (row.min_x === undefined || Number(pos.x) >= row.min_x) &&
      (row.max_x === undefined || Number(pos.x) <= row.max_x))[0] || null;
  }
  // 仅配置的遗迹路线替换自然候选；沿原生暗度/落脚/数量上限，不主动召怪或逐tick补怪。
  var spawnRows = {};
  function potentialSpawns(e) {
    var level = e.getLevel().getLevel();
    if (!inDimension(level) || String(e.getMobCategory()) !== 'MONSTER') return;
    var region = area(level,e.getPos());
    if (!region || !region.rule.sectors) return;
    var route = sector(region,e.getPos());
    if (!route || safe(level,e.getPos(),region)) { e.setCanceled(true); return; }
    var key = region.id + '/' + route.id;
    if (!spawnRows[key]) spawnRows[key] = route.spawns.map(row => {
      var type = ResourceLocation.parse(row.type);
      if (!EntityTypes.containsKey(type)) throw Error('猎场路线实体未注册: ' + row.type);
      return new SpawnerData(EntityTypes.get(type),Number(row.weight),Number(row.min),Number(row.max));
    });
    // API返回只读视图，先复制；只通过原生增删方法改候选。
    var previous = []; e.getSpawnerDataList().forEach(row => previous.push(row));
    previous.forEach(row => e.removeSpawnerData(row));
    spawnRows[key].forEach(row => e.addSpawnerData(row));
  }
  function origin(entity) {
    var tag = entity ? Regions.source(entity) : null;
    if (!tag || String(tag.getString('dimension')) !== cfg.dimension || tag.getInt('version') <= 0) return null;
    var id = String(tag.getString('region')), rule = cfg.regions[id];
    return rule ? {id:id, tier:String(tag.getString('tier')), rule:rule} : null;
  }
  function allowed(player, region) {
    return !!region && player instanceof Player && !(player instanceof Fake) && LDLevel.stage(player) >= Number(region.rule.stage);
  }
  function landing(id) {
    var row = cfg.regions[id];
    return row && row.landing ? row.landing : null;
  }
  function bindServices() {
    if (typeof LDServices === 'undefined' || !LDServices.cfg || !LDServices.cfg.services) throw Error('旅行服务还未就绪');
    var names = ['古原前哨','迷雾幽林','赤岩裂谷','瘴泽遗城','双线霜瘴原','重甲荒原','烬界禁地'];
    var chinese = ['一','二','三','四','五','六','七'];
    var prices = [40,65,95,130,170,220,300];
    var icons = ['minecraft:iron_sword','minecraft:shield','minecraft:blaze_powder','minecraft:ender_pearl','minecraft:snowball','minecraft:netherite_axe','minecraft:netherite_sword'];
    Object.keys(cfg.regions).forEach(function (id) {
      var index = Number(id.substring('hunting_'.length)) - 1, rule = cfg.regions[id], pos = rule.landing;
      if (index < 0 || index >= names.length || !pos) throw Error('猎区落点不完整：' + id);
      var row = LDServices.cfg.services[id] || {};
      row.name = chinese[index] + '区 · ' + names[index]; row.icon = icons[index]; row.base = prices[index];
      row.stage = Number(rule.stage); row.enabled = true;
      row.destination = {type:'fixed',dim:cfg.dimension,x:Number(pos.x),y:64,z:Number(pos.z)};
      LDServices.cfg.services[id] = row;
    });
  }
  function safe(level, pos, region) {
    if (!region) return false;
    var p = landing(region.id); if (!p) return false;
    return Math.abs(Number(pos.x)-Number(p.x)) <= Number(cfg.safe_radius) && Math.abs(Number(pos.z)-Number(p.z)) <= Number(cfg.safe_radius);
  }
  // Born in Chaos 的三个原生谓词不接受猎场群系。仅六区自然候选增加例外，
  // 保留模组各自 gamerule 与原天空/亮度限制；不覆盖其他监听器已有决定。
  var placementRules = {'born_in_chaos_v1:door_knight':'DOORKNIGHTSPAWN',
    'born_in_chaos_v1:skeleton_thrasher':'SKELETONTHRASHERSPAWN',
    'born_in_chaos_v1:zombie_bruiser':'ZOMBIE_BRUISER_SPAWN'};
  var placementErrorReported = false;
  function placement(e) {
    if (String(e.getResult()) !== 'DEFAULT' || String(e.getSpawnType()) !== 'NATURAL') return;
    var id = String(EntityTypes.getKey(e.getEntityType())), field = placementRules[id];
    if (!field) return;
    var access = e.getLevel(), level = access.getLevel(), pos = e.getPos(), region = area(level,pos);
    if (!region || region.id !== 'hunting_6' || safe(level,pos,region)) return;
    var route = sector(region,pos);
    if (!route || !route.spawns.some(row => row.type === id)) return;
    try {
      var rules = Java.loadClass('net.mcreator.borninchaosv.init.BornInChaosV1ModGameRules');
      if (!access.getLevelData().getGameRules().getBoolean(rules[field])) return;
      var light = Number(access.getMaxLocalRawBrightness(pos));
      if (light > (access.canSeeSkyFromBelowWater(pos.above()) ? 4 : 0)) return;
      var biome = access.getBiome(pos);
      if (biome.is(ResourceLocation.parse('minecraft:deep_dark')) || biome.is(ResourceLocation.parse('minecraft:mushroom_fields'))) return;
      e.setResult(PlacementResult.SUCCEED);
    } catch (err) {
      if (!placementErrorReported) { placementErrorReported = true; console.error('[猎场] 六区生成规则不可确认，保留原条件: ' + err); }
    }
  }
  function spawn(e) {
    var level = e.getLevel().getLevel(); if (!inDimension(level)) return;
    var mob = e.getEntity();
    var category;
    try {
      var key = ResourceLocation.parse(String(mob.type));
      if (!EntityTypes.containsKey(key)) throw new Error('实体类型未注册: ' + key);
      category = String(EntityTypes.get(key).getCategory());
    } catch (err) {
      console.error('[猎场] 无法确定出生实体分类，取消出生: ' + err);
      e.setSpawnCancelled(true); return;
    }
    if (category !== 'MONSTER') return;
    var region = area(level,mob.blockPosition());
    if (!region || safe(level,mob.blockPosition(),region) || region.rule.monsters.indexOf(String(mob.type)) < 0) e.setSpawnCancelled(true);
    else if (region.rule.sectors) {
      var route = sector(region,mob.blockPosition());
      if (!route || !route.spawns.some(row => row.type === String(mob.type))) e.setSpawnCancelled(true);
    }
  }
  function damage(e) {
    var target = e.getEntity(), attacker = e.getSource().actual;
    if (!target) return;
    var targetSource = target instanceof Mob ? origin(target) : null;
    var attackerSource = attacker instanceof Mob ? origin(attacker) : null;
    if (!inDimension(target.level) && !targetSource && !attackerSource) return;
    var targetArea = position(target), attackerArea = position(attacker);
    if (attacker instanceof Player) {
      if (targetSource && (!inDimension(target.level) || !allowed(attacker,targetSource) || !targetArea || !attackerArea || targetArea.id !== targetSource.id || attackerArea.id !== targetSource.id)) { e.setCanceled(true); return; }
      if (inDimension(target.level) && (!allowed(attacker,targetArea) || !attackerArea || attackerArea.id !== targetArea.id)) { e.setCanceled(true); return; }
      if (inDimension(target.level) && target instanceof Mob && !targetSource) { e.setCanceled(true); return; }
      if (inDimension(target.level) && target instanceof Mob && safe(attacker.level,attacker.blockPosition(),attackerArea)) { e.setCanceled(true); return; }
    } else if (target instanceof Player && attacker instanceof Mob) {
      if (attackerSource && (!inDimension(target.level) || !allowed(target,attackerSource) || !targetArea || !attackerArea || targetArea.id !== attackerSource.id || attackerArea.id !== attackerSource.id)) { e.setCanceled(true); return; }
      if (inDimension(target.level) && (!attackerSource || !targetArea || !allowed(target,targetArea) || safe(target.level,target.blockPosition(),targetArea))) { e.setCanceled(true); return; }
    }
  }
  function drops(e) {
    var mob = e.getEntity(), source = origin(mob); if (!source) return;
    e.getDrops().forEach(item => {
      var data = item.persistentData;
      data.putString(mark,source.id);
    });
  }
  function pickup(e) {
    var item = e.getItemEntity(), id = String(item.persistentData.getString(mark)), p = e.getPlayer();
    var itemArea = position(item), playerArea = position(p);
    if (inDimension(item.level) && (!itemArea || !playerArea || !allowed(p,itemArea) || playerArea.id !== itemArea.id)) { e.setCanPickup(TriState.FALSE); return; }
    if (id) {
      var rule = cfg.regions[id];
      if (!rule || !allowed(p,{id:id,rule:rule}) || (inDimension(item.level) && itemArea.id !== id)) e.setCanPickup(TriState.FALSE);
    }
  }
  function interact(e) {
    var p = e.getEntity(); if (!(p instanceof Player) || !inDimension(p.level)) return;
    if (p.level.getBlockState(e.getPos()).getBlock() instanceof BedBlock) {
      e.setCanceled(true);
      p.displayClientMessage(Text.of('§7荒原风高夜险，营地是歇脚的好去处。'), true);
      return;
    }
    var target = area(p.level,e.getPos()), current = position(p);
    if (!allowed(p,target) || !current || current.id !== target.id) { e.setCanceled(true); return; }
    var home = landing(target.id), campY = storedCampY(p.level, target.id);
    if (home && campY !== null && e.getPos().getX() === Number(home.x) + 2 && e.getPos().getY() === campY && e.getPos().getZ() === Number(home.z) - 2 &&
        String(p.level.getBlockState(e.getPos()).getBlock().getId()) === 'minecraft:lodestone') {
      e.setCanceled(true);
      if (typeof LDHub === 'undefined') return;
      LDHub.toHub(p); p.persistentData.remove('ld_hub_prev'); LDHub.warp(p, 'south');
      return;
    }
    var be = p.serverLevel().getBlockEntity(e.getPos());
    if (!(be instanceof LootrBlock)) return;
    var previous = be.getInfoLootTable();
    if (!previous || !structureChests[String(previous.location())]) return;
    var route = sector(target,e.getPos()), table = route ? route.loot_table : target.rule.loot_table;
    if (be.hasBeenOpened() || !table) {
      e.setCanceled(true);
      console.error('[猎场] 旧结构容器已使用或缺少区域战利品表，拒绝开启：' + e.getPos());
      return;
    }
    try {
      var wanted = String(table);
      var key = ResourceKey.create(Registries.LOOT_TABLE,ResourceLocation.parse(wanted));
      be.setLootTableInternal(key,0); be.setChanged();
      var written = be.getInfoLootTable();
      if (!written || String(written.location()) !== wanted) throw Error('战利品表未写入');
    } catch (err) {
      e.setCanceled(true);
      console.error('[猎场] 结构容器战利品表切换失败，拒绝开启：' + err);
    }
  }
  function onPlace(e) {
    var level = e.getLevel(), p = e.getEntity();
    if (!inDimension(level) || !(p instanceof Player) || p instanceof Fake) return;
    if (campPart(level,e.getPos())) { e.setCanceled(true); return; }
    var block = e.getPlacedBlock().getBlock();
    var id = String(Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').BLOCK.getKey(block));
    if (!(block instanceof BedBlock) && id.indexOf('waystones:') !== 0) return;
    e.setCanceled(true);
    p.displayClientMessage(Text.of('§7荒原风高夜险，此地无法安床或立碑。'), true);
  }
  function campPart(level,pos) {
    var region = area(level,pos); if (!region) return false;
    var home = landing(region.id), y = storedCampY(level,region.id);
    return !!home && y !== null && Math.abs(Number(pos.getX())-Number(home.x)) <= 4 &&
      Math.abs(Number(pos.getZ())-Number(home.z)) <= 4 && Number(pos.getY()) >= y-1 && Number(pos.getY()) <= y+4;
  }
  function onBreak(e) {
    if (inDimension(e.getLevel()) && campPart(e.getLevel(),e.getPos())) e.setCanceled(true);
  }
  function onCommand(e) {
    var source = e.getParseResults().getContext().getSource();
    var p = source ? source.getPlayer() : null;
    if (!p || !inDimension(p.level)) return;
    var cmd = String(e.getParseResults().getReader().getString() || '').trim().toLowerCase().replace(/^\//, '');
    cmd = cmd.replace(/^ftbessentials:/, '');
    var name = cmd.split(/\s+/)[0];
    if (name !== 'sethome' && name !== 'rtp' && !(name === 'home' && /^home\s+set(?:\s|$)/.test(cmd))) return;
    e.setCanceled(true);
    p.displayClientMessage(Text.of('§7荒原风高夜险，营地是歇脚的好去处。'), true);
  }
  var areaNames = ['古原前哨','迷雾幽林','赤岩裂谷','瘴泽遗城','双线霜瘴原','重甲荒原','烬界禁地'];
  var areaTitles = [
    ['§e古 原 前 哨','§7一区猎场 · 荒风初起，正是试剑之时'],
    ['§a迷 雾 幽 林','§7二区猎场 · 密林深处冷箭潜伏'],
    ['§c赤 岩 裂 谷','§7三区猎场 · 焦土灼热，邪术暗涌'],
    ['§2瘴 泽 遗 城','§7四区猎场 · 毒雾漫野，备好抗毒汤药'],
    ['§b双 线 霜 瘴 原','§7五区猎场 · 北霜南瘴，东林藏暮色奇珍'],
    ['§6重 甲 荒 原','§7六区猎场 · 铁骑孤魂，非利刃难破重甲'],
    ['§4烬 界 禁 地','§7七区猎场 · 烈焰余烬中沉睡着绝世神珍']
  ];
  var stages = ['一阶·安身','二阶·开拓','三阶·精工','四阶·启灵','五阶·远征','六阶·御能','七阶·破界','八阶·化境','九阶·登极','十阶·薪传'];
  var travelState = {};
  function warning(p, id) {
    var index = Number(id.substring('hunting_'.length)) - 1, rule = cfg.regions[id];
    if (!rule || !areaNames[index]) return;
    var msg = '§c前方迷雾翻涌——踏入【' + areaNames[index] + '】需先点燃【' + stages[Number(rule.stage)] + '】';
    if (typeof XHUiBus !== 'undefined') XHUiBus.action(p, 0, 15, msg);
    else p.displayClientMessage(Text.of(msg), true);
  }
  function nearLocked(p) {
    var x = Number(p.getX()), z = Number(p.getZ()), stage = Number(LDLevel.stage(p)), best = null, distance = 13;
    Object.keys(cfg.regions).forEach(function (id) {
      var r = cfg.regions[id], b = r.bounds;
      if (!b || Number(r.stage) <= stage) return;
      var dx = Math.max(Number(b.min_x) - x, 0, x - (Number(b.max_x) + 1));
      var dz = Math.max(Number(b.min_z) - z, 0, z - (Number(b.max_z) + 1));
      var d = Math.max(dx, dz);
      if (d <= 12 && d < distance) { best = id; distance = d; }
    });
    return best;
  }
  function title(p, id) {
    var row = areaTitles[Number(id.substring('hunting_'.length)) - 1];
    if (!row) return;
    var name = String(p.getGameProfile().getName());
    p.server.runCommandSilent('title ' + name + ' times 5 40 5');
    p.server.runCommandSilent('title ' + name + ' subtitle ' + JSON.stringify({text:row[1]}));
    p.server.runCommandSilent('title ' + name + ' title ' + JSON.stringify({text:row[0]}));
  }
  function forget(p) { delete travelState[String(p.uuid)]; }
  function tick(e) {
    var p = e.getEntity();
    if (!(p instanceof Player) || p instanceof Fake || !inDimension(p.level)) return;
    if (Number(p.server.tickCount) % Number(cfg.sample_ticks) !== 0) return;
    var region = position(p);
    var uid = String(p.uuid), last = travelState[uid];
    if (!region || !allowed(p,region)) {
      var point;
      try { point = last && last.safe ? last.safe : LDServices.checkedDestination(p,'hunting_1'); }
      catch (err) {
        if (Number(p.server.tickCount) % 40 === 0) p.displayClientMessage(Text.of('猎场回退落点不可用，请用传送页免费回主城。').red(),true);
        return;
      }
      p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](p.serverLevel(),point.x,point.y,point.z,0,0);
      if (region) warning(p, region.id);
      return;
    }
    if (!last || last.id !== region.id) title(p,region.id);
    travelState[uid] = {id:region.id, safe:{x:Number(p.getX()), y:Number(p.getY()), z:Number(p.getZ())}};
    var center = landing(region.id);
    if (center && Math.abs(Number(p.getX()) - Number(center.x)) < 128 && Math.abs(Number(p.getZ()) - Number(center.z)) < 128) ensureCamp(p.level,region.id);
    var near = nearLocked(p); if (near) warning(p,near);
    if (region && safe(p.level,p.blockPosition(),region)) {
      var home = landing(region.id), pid = String(p.uuid);
      if (home && Math.abs(Number(p.getX()) - Number(home.x)) <= 4 && Math.abs(Number(p.getZ()) - Number(home.z)) <= 4 &&
          !p.hasEffect(MobEffects.REGENERATION)) p.addEffect(new MobEffectInstance(MobEffects.REGENERATION,60,0,false,false));
      p.level.getEntitiesOfClass(Mob,p.getBoundingBox().inflate(12)).forEach(m => {
        if (!m || !m.isAlive() || m.isRemoved() || String(m.getEntityType().getCategory()) !== 'MONSTER') return;
        var tgt = m.getTarget();
        if (tgt && String(tgt.uuid) === pid) {
          m.setTarget(null);
          if (m.getNavigation()) m.getNavigation().stop();
        }
        if (home && safe(p.level,m.blockPosition(),region)) {
          var dx = Number(m.getX()) - (Number(home.x) + 0.5), dz = Number(m.getZ()) - (Number(home.z) + 0.5);
          var len = Math.hypot(dx,dz);
          var ux = len > 0.05 ? dx / len : 1, uz = len > 0.05 ? dz / len : 0;
          m.setDeltaMovement(new Vec(ux * 0.35, 0.08, uz * 0.35));
          m.hurtMarked = true;
        }
      });
    }
    if (typeof XHTrial !== 'undefined') XHTrial.observeMovement(p,region);
  }
  return {cfg:cfg, area:area, position:position, origin:origin, allowed:allowed, landing:landing, safe:safe, sector:sector,
    placementRules:placementRules, ensureCamp:ensureCamp, requireLandingY:requireLandingY, warmAllCamps:warmAllCamps,
    bindServices:bindServices, potentialSpawns:potentialSpawns, placement:placement, spawn:spawn, damage:damage, drops:drops, pickup:pickup, interact:interact, onPlace:onPlace, onBreak:onBreak, onCommand:onCommand, tick:tick, forget:forget};
})();
ServerEvents.loaded(e => { XHHunting.bindServices(); XHHunting.warmAllCamps(e.server); });
ServerEvents.tick(e => { if (Number(e.server.tickCount) % 20 === 0) XHHunting.warmAllCamps(e.server); });
PlayerEvents.loggedOut(e => XHHunting.forget(e.player));
// FTB 的目的地钩子同时覆盖传送请求与旧家；正常离开猎场的行程仍可使用。
(function () {
  var Event = Java.loadClass('dev.ftb.mods.ftbessentials.api.event.TeleportImmediateEvent');
  var Listener = Java.loadClass('dev.ftb.mods.ftbessentials.api.event.TeleportImmediateEvent$TeleportImmediate');
  var Result = Java.loadClass('dev.architectury.event.CompoundEventResult');
  var listener = new Listener({teleport: function (p, dest) {
    if (String(dest.dimension().location()) !== XHHunting.cfg.dimension) return Result.pass();
    return Result.interruptFalse(dest.failed(Text.of('§7[低语] 猎场须从远征入口出发，备好渡资再启程。')));
  }});
  Event.TELEPORT.register(listener);
  ServerEvents.unloaded(e => Event.TELEPORT.unregister(listener));
})();
var XHHuntingPriority = Java.loadClass('net.neoforged.bus.api.EventPriority');
(function () {
  var Bridge = Java.loadClass('cn.xinhuo.compat.HuntingSpawnBridge');
  var Consumer = Java.loadClass('java.util.function.Consumer');
  var ArrayList = Java.loadClass('java.util.ArrayList');
  var sectorIds = new ArrayList();
  Object.keys(XHHunting.cfg.regions || {}).forEach(id => {
    if (XHHunting.cfg.regions[id] && XHHunting.cfg.regions[id].sectors) sectorIds.add(id);
  });
  var placementIds = new ArrayList();
  Object.keys(XHHunting.placementRules || {}).forEach(id => placementIds.add(id));
  Bridge.install(
    String(XHHunting.cfg.dimension),
    sectorIds,
    placementIds,
    new Consumer({accept: function (e) { XHHunting.potentialSpawns(e); }}),
    new Consumer({accept: function (e) { XHHunting.placement(e); }})
  );
  Bridge.installFinalize(new Consumer({accept: function (e) { XHHunting.spawn(e); }}));
})();
NativeEvents.onEvent(XHHuntingPriority.HIGHEST,Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent'),e => XHHunting.damage(e));
NativeEvents.onEvent(XHHuntingPriority.LOWEST,Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDropsEvent'),e => XHHunting.drops(e));
NativeEvents.onEvent(XHHuntingPriority.HIGHEST,Java.loadClass('net.neoforged.neoforge.event.entity.player.ItemEntityPickupEvent$Pre'),e => XHHunting.pickup(e));
NativeEvents.onEvent(XHHuntingPriority.HIGHEST,Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock'),e => XHHunting.interact(e));
NativeEvents.onEvent(XHHuntingPriority.HIGHEST,Java.loadClass('net.neoforged.neoforge.event.level.BlockEvent$EntityPlaceEvent'),e => XHHunting.onPlace(e));
NativeEvents.onEvent(XHHuntingPriority.HIGHEST,Java.loadClass('net.neoforged.neoforge.event.level.BlockEvent$BreakEvent'),e => XHHunting.onBreak(e));
NativeEvents.onEvent(XHHuntingPriority.HIGHEST,Java.loadClass('net.neoforged.neoforge.event.CommandEvent'),e => XHHunting.onCommand(e));
NativeEvents.onEvent(XHHuntingPriority.LOWEST,Java.loadClass('net.neoforged.neoforge.event.tick.PlayerTickEvent$Post'),e => XHHunting.tick(e));
