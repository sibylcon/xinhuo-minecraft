// 中间件与讨伐印记、令牌；贴图自绘（pack/kubejs/assets/kubejs/textures/item、block）。
// 不给 .texture() 时 KubeJS 按 kubejs:item|block/<id> 取图，这里就是自绘那张（F44）。
StartupEvents.registry('item', event => {
  // 强化石具备独立 item ID，拆解匹配不依赖易混淆的自定义组件。
  // 通用只替代本级专精用料，不形成第四层属性。
  // 显式注册便于现有静态注册表与汉化工具识别；四类各十级。
  event.create('enhancement_attack_1').displayName('攻击强化石 I').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_attack_2').displayName('攻击强化石 II').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_attack_3').displayName('攻击强化石 III').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_attack_4').displayName('攻击强化石 IV').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_attack_5').displayName('攻击强化石 V').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_attack_6').displayName('攻击强化石 VI').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_attack_7').displayName('攻击强化石 VII').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_attack_8').displayName('攻击强化石 VIII').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_attack_9').displayName('攻击强化石 IX').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_attack_10').displayName('攻击强化石 X').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_defense_1').displayName('防御强化石 I').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_defense_2').displayName('防御强化石 II').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_defense_3').displayName('防御强化石 III').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_defense_4').displayName('防御强化石 IV').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_defense_5').displayName('防御强化石 V').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_defense_6').displayName('防御强化石 VI').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_defense_7').displayName('防御强化石 VII').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_defense_8').displayName('防御强化石 VIII').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_defense_9').displayName('防御强化石 IX').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_defense_10').displayName('防御强化石 X').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_magic_1').displayName('魔法强化石 I').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_magic_2').displayName('魔法强化石 II').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_magic_3').displayName('魔法强化石 III').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_magic_4').displayName('魔法强化石 IV').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_magic_5').displayName('魔法强化石 V').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_magic_6').displayName('魔法强化石 VI').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_magic_7').displayName('魔法强化石 VII').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_magic_8').displayName('魔法强化石 VIII').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_magic_9').displayName('魔法强化石 IX').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_magic_10').displayName('魔法强化石 X').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_universal_1').displayName('通用强化石 I').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_universal_2').displayName('通用强化石 II').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_universal_3').displayName('通用强化石 III').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_universal_4').displayName('通用强化石 IV').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_universal_5').displayName('通用强化石 V').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_universal_6').displayName('通用强化石 VI').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_universal_7').displayName('通用强化石 VII').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_universal_8').displayName('通用强化石 VIII').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_universal_9').displayName('通用强化石 IX').texture('minecraft:item/amethyst_shard');
  event.create('enhancement_universal_10').displayName('通用强化石 X').texture('minecraft:item/amethyst_shard');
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
