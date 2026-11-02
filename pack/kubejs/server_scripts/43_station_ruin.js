// T1 出生点：把「河边的驿站只剩下地基」做成真的。只在第一次生成，幂等；只替换自然地面和空气，
// 不会覆盖玩家放下的方块。位置：世界出生点，11×11 的破地基、门框、两段断墙与碎石。
var LDRuin = (() => {
  var MARK = 'liandong_ruin_v1';
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var REG = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var TYPES = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
  var GROUND = {
    'minecraft:grass_block': 1, 'minecraft:dirt': 1, 'minecraft:coarse_dirt': 1,
    'minecraft:podzol': 1, 'minecraft:rooted_dirt': 1, 'minecraft:stone': 1,
    'minecraft:andesite': 1, 'minecraft:granite': 1, 'minecraft:diorite': 1,
    'minecraft:gravel': 1, 'minecraft:sand': 1, 'minecraft:red_sand': 1,
    'minecraft:snow_block': 1, 'minecraft:calcite': 1, 'minecraft:tuff': 1,
    'minecraft:moss_block': 1, 'minecraft:clay': 1
  };
  var AIR = 'minecraft:air';

  function natural(id) { return !!GROUND[id]; }
  function hashed(a, b) { var h = (a * 73856093) ^ (b * 19349663); return (h < 0 ? -h : h) % 10; }
  function state(id) { return REG.BLOCK.get(RL.parse(id)).defaultBlockState(); }

  // 返回脚站的高度：地面顶上一格。
  function feetY(level, x, z) {
    return level.getHeight(TYPES.MOTION_BLOCKING_NO_LEAVES, x, z);
  }

  function putGround(level, x, y, z, id) {
    var b = level.getBlock(x, y, z);
    if (natural(b.id)) b.setBlockState(state(id));
  }

  function putAir(level, x, y, z, id) {
    var b = level.getBlock(x, y, z);
    if (b.id === AIR) b.setBlockState(state(id));
  }

  function clearPlant(level, x, y, z) {
    var b = level.getBlock(x, y, z);
    var id = b.id;
    if (id === AIR || id.indexOf('water') >= 0 || id.indexOf('lava') >= 0) return;
    if (!b.blockState.canOcclude()) b.setBlockState(state(AIR));
  }

  function build(server) {
    var data = server.persistentData;
    if (data.getBoolean(MARK)) return;
    var level = server.overworld();
    var sp = level.getSharedSpawnPos();
    var base = feetY(level, sp.x, sp.z);
    var i, dx, dz, x, z, h, wall;
    var wallIds = ['minecraft:stone_bricks', 'minecraft:cracked_stone_bricks', 'minecraft:mossy_stone_bricks'];

    // 先看看这块地是不是已经有人住：统计 11×11 里自然地面之外的方块。
    var foreign = 0;
    for (dx = -5; dx <= 5; dx++) {
      for (dz = -5; dz <= 5; dz++) {
        h = feetY(level, sp.x + dx, sp.z + dz);
        for (var dy = -1; dy <= 3; dy++) {
          var b = level.getBlock(sp.x + dx, h + dy, sp.z + dz);
          if (b.id !== AIR && !natural(b.id) && b.blockState.canOcclude()) foreign++;
        }
      }
    }
    if (foreign > 40) {
      console.info('[驿站废墟] 出生点已有建筑（非自然方块 ' + foreign + '），不生成');
      return;
    }

    for (dx = -5; dx <= 5; dx++) {
      for (dz = -5; dz <= 5; dz++) {
        x = sp.x + dx; z = sp.z + dz;
        h = feetY(level, x, z);
        if (Math.abs(h - base) > 3) continue;
        var edge = Math.abs(dx) === 5 || Math.abs(dz) === 5;
        wall = wallIds[hashed(dx + 11, dz + 7) % 3];

        // 清掉地基范围内的草和花，让废墟露出来；边沿也要清，否则地基放不进草里。
        clearPlant(level, x, h, z);
        clearPlant(level, x, h + 1, z);
        if (edge && hashed(dx, dz) >= 3) {
          putAir(level, x, h, z, wall);          // 一圈齐脚高的地基
          if (hashed(dz + 3, dx + 7) < 4) putAir(level, x, h + 1, z, wall);  // 断墙
          if (hashed(dx + 5, dz + 5) < 2) putAir(level, x, h + 2, z, wall);
        }
      }
    }

    // 南边门框：两根原木柱子，一根歪掉的横梁。
    var sx = sp.x, sz = sp.z + 5;
    var sy = feetY(level, sx - 1, sz);
    putAir(level, sx - 1, sy, sz, 'minecraft:oak_log');
    putAir(level, sx - 1, sy + 1, sz, 'minecraft:oak_log');
    putAir(level, sx + 1, sy, sz, 'minecraft:oak_log');
    putAir(level, sx + 1, sy + 1, sz, 'minecraft:oak_log');
    putAir(level, sx, sy + 2, sz, 'minecraft:oak_planks');

    // 两根断掉的角柱。
    for (var k = 0; k < 2; k++) {
      var cx = sp.x + (k === 0 ? -5 : 5), cz = sp.z - 5;
      var cy = feetY(level, cx, cz);
      putGround(level, cx, cy - 1, cz, 'minecraft:stone_bricks');
      putAir(level, cx, cy, cz, 'minecraft:oak_log');
      if (k === 0) putAir(level, cx, cy + 1, cz, 'minecraft:oak_log');
      putAir(level, cx, cy + 2, cz, 'minecraft:stone_brick_slab');
    }

    // 散落的碎石，铺在地基外沿。
    for (i = 0; i < 10; i++) {
      dx = (i * 7) % 13 - 6; dz = (i * 5) % 13 - 6;
      if (Math.abs(dx) < 6 && Math.abs(dz) < 6) continue;
      x = sp.x + dx; z = sp.z + dz;
      h = feetY(level, x, z);
      putGround(level, x, h - 1, z, i % 3 === 0 ? 'minecraft:cobblestone' : 'minecraft:stone_bricks');
      putAir(level, x, h, z, 'minecraft:stone_brick_slab');
    }

    data.putBoolean(MARK, true);
    data.putInt('liandong_ruin_x', sp.x);
    data.putInt('liandong_ruin_y', base);
    data.putInt('liandong_ruin_z', sp.z);
    console.info('[驿站废墟] 已在出生点 ' + sp.x + ',' + base + ',' + sp.z + ' 生成');
  }

  return {build: build};
})();

ServerEvents.loaded(e => LDRuin.build(e.server));
