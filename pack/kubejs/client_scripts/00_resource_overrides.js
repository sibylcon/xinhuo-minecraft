// 本版NeoForge的内置mod资源排在KubeJS文件资源之后。
// 用官方last生成阶段保证明确的整合资源覆盖生效；不修改jar或吞掉日志。
ClientEvents.generateAssets('last', e => {
 const files = [
  'born_in_chaos_v1:animations/babyskeleton.animation.json',
  'born_in_chaos_v1:animations/babyskeletondeamon.animation.json',
  'born_in_chaos_v1:animations/boneimp.animation.json',
  'born_in_chaos_v1:animations/scarletpersecutor.animation.json',
  'mowziesmobs:animations/elokosa.animation.json',
  'mowziesmobs:animations/umvuthi.animation.json'
 ];
 // L8-res-01：指南书中文页（tools/scripts/l8_res.py 生成），需压过模组与社区汉化包里的旧中文页。
 const books = JsonIO.read('kubejs/assets/liandong/l8_books.json');
 if (books === null) throw Error('整合资源缺失：liandong/l8_books.json');
 books.files.forEach(id => files.push(id));
 files.forEach(id => {
  const data = JsonIO.read('kubejs/assets/' + id.replace(':', '/'));
  if (data === null) throw Error('整合资源缺失：' + id);
  e.json(id, data);
 });
 // 语言表按原物品命名空间生成，避免跨namespace语言载入顺序覆盖名称。
 const names = JsonIO.read('kubejs/assets/liandong/lang/zh_cn.json');
 const byNamespace = {};
 // L8：社区包/模组里仍是英文或中英混排的键，按普查记录的原命名空间置顶覆盖。
 const overrides = JsonIO.read('kubejs/assets/liandong/lang_override/zh_cn.json');
 if (overrides === null) throw Error('整合资源缺失：lang_override/zh_cn.json');
 Object.keys(overrides).forEach(ns => {
  byNamespace[ns] = {};
  Object.keys(overrides[ns]).forEach(key => { byNamespace[ns][key] = overrides[ns][key]; });
 });
 // L10：后续新增模组修订单独维护，避免重跑旧批次生成器覆盖已修文字。
 const latest = JsonIO.read('kubejs/assets/liandong/l10_lang.json');
 if (latest === null) throw Error('整合资源缺失：liandong/l10_lang.json');
 Object.keys(latest).forEach(ns => {
  if (!byNamespace[ns]) byNamespace[ns] = {};
  Object.keys(latest[ns]).forEach(key => { byNamespace[ns][key] = latest[ns][key]; });
 });
 // L12：普查剩下的缺键（思索/Sodium/新生魔艺建造工具等）与讨伐门战斗文字润色。
 const l12 = JsonIO.read('kubejs/assets/liandong/l12_lang.json');
 if (l12 === null) throw Error('整合资源缺失：liandong/l12_lang.json');
 Object.keys(l12).forEach(ns => {
  if (!byNamespace[ns]) byNamespace[ns] = {};
  Object.keys(l12[ns]).forEach(key => { byNamespace[ns][key] = l12[ns][key]; });
 });
 // 语言键→资源命名空间：item./block./entity./enchantment. 后第二段是模组命名空间；modmenu./fml. 前缀本身是命名空间。
 // 不认识的键前缀直接报错，避免生成非法 ID（旧版用 split('.')[1] 让 modmenu.nameTranslation.* 变成 nameTranslation 命名空间）。
 const namespaceOf = key => {
  const parts = key.split('.');
  if (parts[0] === 'modmenu' || parts[0] === 'fml') return parts[0];
  if (parts[0] === 'liandong') return 'liandong';
  if (['item', 'block', 'entity', 'enchantment'].indexOf(parts[0]) >= 0 && parts.length > 2) return parts[1];
  throw Error('未识别的语言键前缀：' + key);
 };
 Object.keys(names).forEach(key => {
  const ns = namespaceOf(key);
  if (!/^[a-z0-9_.-]+$/.test(ns)) throw Error('非法命名空间：' + ns + '（键 ' + key + '）');
  if (!byNamespace[ns]) byNamespace[ns] = {};
  byNamespace[ns][key] = names[key];
 });
 // T0b：模组自带译名需由最高优先级资源表统一世界内称呼。
 const coldSweat = JsonIO.read('kubejs/assets/cold_sweat/lang/zh_cn.json');
 if (coldSweat === null) throw Error('整合资源缺失：cold_sweat/lang/zh_cn.json');
 if (!byNamespace.cold_sweat) byNamespace.cold_sweat = {};
 Object.keys(coldSweat).forEach(key => { byNamespace.cold_sweat[key] = coldSweat[key]; });
 Object.keys(byNamespace).forEach(ns => e.json(ns + ':lang/zh_cn.json', byNamespace[ns]));
});
