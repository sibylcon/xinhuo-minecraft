// 实地遗迹图志：只读已加载起点，本人主动调查；个人持久数据单独命名空间。
var XHFieldAtlas = (() => {
  var Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Identity = Java.loadClass('java.util.IdentityHashMap');
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var KEY = 'xh_field_atlas_v1', DIM = 'twilightforest:twilight_forest', LIMIT = 20, RADIUS = 8;
  // 仅限流调查，不持久化；重载/重启清空，不改变图志记录。
  var Ticker = Java.loadClass('com.google.common.base.Ticker').systemTicker();
  var scanNext = new (Java.loadClass('java.util.HashMap'))();
  var scanWindow = null, scansInWindow = 0;
  var SCAN_LIMIT = 1024, PER_PLAYER_MS = 2000, WINDOW_MS = 1000, WINDOW_SCANS = 16;
  function allowScan(p) {
    // Ticker.read 只用于进程内单调间隔，不受系统墙钟回拨影响。
    var now = Math.floor(Number(Ticker.read()) / 1000000), key = String(p.uuid);
    if (!isFinite(now)) throw Error('图志调查暂不可用，未写入记录');
    var it = scanNext.entrySet().iterator();
    while (it.hasNext()) if (Number(it.next().getValue()) <= now) it.remove();
    var next = scanNext.get(key);
    if (next !== null && now < Number(next)) throw Error('调查过快，请稍后再试；未写入记录');
    if (scanNext.size() >= SCAN_LIMIT) throw Error('调查暂时繁忙，请稍后再试；未写入记录');
    if (scanWindow === null || now < scanWindow || now - scanWindow >= WINDOW_MS) {
      scanWindow = now; scansInWindow = 0;
    }
    if (scansInWindow >= WINDOW_SCANS) throw Error('调查暂时繁忙，请稍后再试；未写入记录');
    scanNext.put(key,now + PER_PLAYER_MS); scansInWindow++;
  }
  var kinds = [
    {id:'twilightforest:naga_courtyard', name:'娜迦庭院', icon:'minecraft:mossy_stone_bricks'},
    {id:'twilightforest:lich_tower', name:'巫妖塔', icon:'minecraft:bookshelf'},
    {id:'twilightforest:dark_tower', name:'黑暗高塔', icon:'twilightforest:ghast_trap'}
  ];
  var marks = ['未标记','待深入','取材','暂缓'];
  function same(a,b) { var m = new Identity(); m.put(a,true); return m.containsKey(b); }
  function real(p) {
    return p instanceof Player && !(p instanceof Fake) && p.isAlive() && !p.isSpectator() &&
      same(p,p.server.getPlayerList().getPlayer(p.getGameProfile().getId()));
  }
  function requireReal(p) { if (!real(p)) throw Error('本人当前不可操作图志'); }
  function kind(id) { for (var i=0;i<kinds.length;i++) if (kinds[i].id === id) return kinds[i]; return null; }
  function integer(n, bound) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && Math.abs(n) <= bound; }
  function entryKey(row) { return row.dimension + '|' + row.type + '|' + row.startX + '|' + row.startZ; }
  function load(p) {
    requireReal(p);
    var tag = p.persistentData;
    if (!tag.contains(KEY)) return {version:1, entries:[]};
    if (!tag.contains(KEY,8)) throw Error('图志数据类型异常，原数据已保留');
    var raw = String(tag.getString(KEY));
    if (raw.length > 20000) throw Error('图志数据过长，原数据已保留');
    var v;
    try { v=JSON.parse(raw); } catch (err) { throw Error('图志数据无法读取，原数据已保留'); }
    if (!v || typeof v !== 'object' || Array.isArray(v) || v.version !== 1 || !Array.isArray(v.entries) || v.entries.length > kinds.length*LIMIT)
      throw Error('图志数据格式异常，原数据已保留');
    var counts = {}, seen = {};
    v.entries.forEach(function(r) {
      if (!r || typeof r !== 'object' || Array.isArray(r) || !kind(r.type) || r.dimension !== DIM ||
          !integer(r.startX,1875001) || !integer(r.startZ,1875001) ||
          !integer(r.x,30000000) || !integer(r.y,4096) || !integer(r.z,30000000) ||
          !integer(r.time,8640000000000000) || r.time < 0 || marks.indexOf(r.mark) < 0)
        throw Error('图志记录异常，原数据已保留');
      var key = entryKey(r); if (seen[key]) throw Error('图志记录重复，原数据已保留');
      seen[key]=true; counts[r.type]=(counts[r.type]||0)+1;
      if (counts[r.type] > LIMIT) throw Error('图志记录超限，原数据已保留');
    });
    return v;
  }
  function save(p,v) {
    requireReal(p);
    var text=JSON.stringify(v); if (text.length > 20000) throw Error('图志数据超限，原数据已保留');
    // 只替换本键，不动同一 persistentData 中其他键；异常时不盲重试。
    try { p.persistentData.putString(KEY,text); }
    catch (err) { console.error('[实地图志] 保存状态不确定：' + err); throw Error('图志保存状态不确定，请重开查看，不要重复操作'); }
  }
  function overview(p) {
    var entries=load(p).entries;
    return kinds.map(function(k) { return {id:k.id,name:k.name,count:entries.filter(function(r) { return r.type === k.id; }).length}; });
  }
  function list(p,id) {
    if (!kind(id)) throw Error('未知遗迹类型');
    return load(p).entries.filter(function(r) { return r.type === id; }).map(function(r) {
      return {key:entryKey(r), dimension:r.dimension, x:r.x, y:r.y, z:r.z, time:r.time, mark:r.mark};
    });
  }
  function findLoaded(p,id) {
    var lv=p.serverLevel();
    if (String(lv.dimension) !== DIM) throw Error('请先到暮色森林现场调查');
    var registry=lv.registryAccess().registryOrThrow(Registries.STRUCTURE);
    var structure=registry.get(ResourceLocation.parse(id));
    if (!structure) throw Error('当前遗迹类型不可用，未记录');
    var pos=p.blockPosition(), cx=Math.floor(Number(pos.getX())/16), cz=Math.floor(Number(pos.getZ())/16);
    var source=lv.getChunkSource(), best=null, bestDistance=Infinity;
    // 仅检查本人周围17×17个已加载 FULL 区块中的起点；不请求加载或生成。
    for (var dx=-RADIUS;dx<=RADIUS;dx++) for (var dz=-RADIUS;dz<=RADIUS;dz++) {
      var chunk=source.getChunkNow(cx+dx,cz+dz); if (!chunk) continue;
      var start=chunk.getStartForStructure(structure);
      if (!start || !start.isValid() || !start.getBoundingBox().isInside(pos)) continue;
      var cp=start.getChunkPos(), sx=Number(cp.x), sz=Number(cp.z), distance=dx*dx+dz*dz;
      if (!integer(sx,1875001) || !integer(sz,1875001)) throw Error('遗迹起点不可确认，未记录');
      if (!best || distance < bestDistance) { best={startX:sx,startZ:sz}; bestDistance=distance; }
    }
    if (!best) throw Error('已加载范围内证据不足：请在遗迹内靠近起点后重试；不代表遗迹不存在');
    return best;
  }
  function investigate(p,id) {
    requireReal(p); if (!kind(id)) throw Error('未知遗迹类型');
    allowScan(p);
    var data=load(p), start=findLoaded(p,id), pos=p.blockPosition();
    requireReal(p);
    var row={type:id,dimension:DIM,startX:start.startX,startZ:start.startZ,
      x:Number(pos.getX()),y:Number(pos.getY()),z:Number(pos.getZ()),time:Date.now(),mark:marks[0]};
    var key=entryKey(row), count=0;
    data.entries.forEach(function(r) { if (r.type === id) count++; });
    if (data.entries.some(function(r) { return entryKey(r) === key; })) return '这处遗迹已有到访记录；原记录和标记保留';
    if (count >= LIMIT) throw Error('此类遗迹已满20处，原记录保留');
    data.entries.push(row); save(p,data); return '已记录本人到访；不代表清理或取箱';
  }
  function mark(p,id,key,expected) {
    requireReal(p); if (!kind(id) || typeof key !== 'string' || marks.indexOf(expected)<0) throw Error('图志选择已失效');
    var data=load(p), row=null;
    data.entries.forEach(function(r) { if (r.type === id && entryKey(r) === key) row=r; });
    if (!row || row.mark !== expected) throw Error('记录已变化，请重新打开图志');
    row.mark=marks[(marks.indexOf(row.mark)+1)%marks.length]; save(p,data);
    return '已标记为' + row.mark + '；这是本人自述';
  }
  function dungeonProof(p,id) {
    requireReal(p);
    if (p.isCreative() || p.isSpectator() || !kind(id)) throw Error('只有本人在生存或冒险模式下才能实地探索');
    allowScan(p);
    var start=findLoaded(p,id);
    requireReal(p);
    if (p.isCreative() || p.isSpectator()) throw Error('模式已变化，未登记');
    return {type:id,startX:start.startX,startZ:start.startZ};
  }
  return {kinds:kinds, real:real, overview:overview, list:list, investigate:investigate, mark:mark, dungeonProof:dungeonProof};
})();
