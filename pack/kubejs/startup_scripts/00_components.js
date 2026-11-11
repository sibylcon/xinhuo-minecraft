// 中间件与讨伐印记、令牌；贴图自绘（pack/kubejs/assets/kubejs/textures/item、block）。
// 不给 .texture() 时 KubeJS 按 kubejs:item|block/<id> 取图，这里就是自绘那张（F44）。
StartupEvents.registry('item', event => {
  // 独立身份，不加入下界之星标签；补发不能成为配方材料来源。
  event.create('server_menu').displayName('联动菜单');
  event.create('sealed_component').displayName('蜡封机械组件');
  event.create('resonant_mechanism').displayName('共鸣精密构件');
  event.create('mark_bone').displayName('骸骨印记');
  event.create('mark_rot').displayName('腐朽印记');
  event.create('mark_void').displayName('虚空印记');
  event.create('token_bone').displayName('骸骨讨伐令').rarity('rare');
  event.create('token_rot').displayName('腐朽讨伐令').rarity('rare');
  event.create('token_void').displayName('虚空讨伐令').rarity('rare');
  event.create('epoch_relic_1').displayName('初纪遗物·烬心').maxStackSize(1);
  event.create('tinder').displayName('火种')
    .tooltip(Text.translate('item.kubejs.tinder.desc'));
});

StartupEvents.registry('block', event => {
  // 不给 .texture() 时按 kubejs:block/<id> 取图，自动生成 cube_all 模型。
  event.create('hearth').displayName('心火炉').stoneSoundType().hardness(3.5)
    .requiresTool(true).lightLevel(0.8)
    .tagBlock('minecraft:mineable/pickaxe');
});
