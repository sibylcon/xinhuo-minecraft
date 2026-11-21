// 中间件与讨伐印记、令牌；贴图自绘（pack/kubejs/assets/kubejs/textures/item、block）。
// 不给 .texture() 时 KubeJS 按 kubejs:item|block/<id> 取图，这里就是自绘那张（F44）。
StartupEvents.registry('item', event => {
  // 淬火石保留既有 item ID 以保证线上仓库零损迁移；四系各十级，按阶位区分品阶与自绘贴图。
  // 鎏金淬火石仅替代同级专精用料，不形成第四层属性。
  event.create('enhancement_attack_1').displayName('赤焰淬火石 I');
  event.create('enhancement_attack_2').displayName('赤焰淬火石 II');
  event.create('enhancement_attack_3').displayName('赤焰淬火石 III');
  event.create('enhancement_attack_4').displayName('赤焰淬火石 IV').rarity('uncommon');
  event.create('enhancement_attack_5').displayName('赤焰淬火石 V').rarity('uncommon');
  event.create('enhancement_attack_6').displayName('赤焰淬火石 VI').rarity('uncommon');
  event.create('enhancement_attack_7').displayName('赤焰淬火石 VII').rarity('rare');
  event.create('enhancement_attack_8').displayName('赤焰淬火石 VIII').rarity('rare');
  event.create('enhancement_attack_9').displayName('赤焰淬火石 IX').rarity('rare');
  event.create('enhancement_attack_10').displayName('赤焰淬火石 X').rarity('epic');

  event.create('enhancement_defense_1').displayName('苍铁淬火石 I');
  event.create('enhancement_defense_2').displayName('苍铁淬火石 II');
  event.create('enhancement_defense_3').displayName('苍铁淬火石 III');
  event.create('enhancement_defense_4').displayName('苍铁淬火石 IV').rarity('uncommon');
  event.create('enhancement_defense_5').displayName('苍铁淬火石 V').rarity('uncommon');
  event.create('enhancement_defense_6').displayName('苍铁淬火石 VI').rarity('uncommon');
  event.create('enhancement_defense_7').displayName('苍铁淬火石 VII').rarity('rare');
  event.create('enhancement_defense_8').displayName('苍铁淬火石 VIII').rarity('rare');
  event.create('enhancement_defense_9').displayName('苍铁淬火石 IX').rarity('rare');
  event.create('enhancement_defense_10').displayName('苍铁淬火石 X').rarity('epic');

  event.create('enhancement_magic_1').displayName('星芒淬火石 I');
  event.create('enhancement_magic_2').displayName('星芒淬火石 II');
  event.create('enhancement_magic_3').displayName('星芒淬火石 III');
  event.create('enhancement_magic_4').displayName('星芒淬火石 IV').rarity('uncommon');
  event.create('enhancement_magic_5').displayName('星芒淬火石 V').rarity('uncommon');
  event.create('enhancement_magic_6').displayName('星芒淬火石 VI').rarity('uncommon');
  event.create('enhancement_magic_7').displayName('星芒淬火石 VII').rarity('rare');
  event.create('enhancement_magic_8').displayName('星芒淬火石 VIII').rarity('rare');
  event.create('enhancement_magic_9').displayName('星芒淬火石 IX').rarity('rare');
  event.create('enhancement_magic_10').displayName('星芒淬火石 X').rarity('epic');

  event.create('enhancement_universal_1').displayName('鎏金淬火石 I');
  event.create('enhancement_universal_2').displayName('鎏金淬火石 II');
  event.create('enhancement_universal_3').displayName('鎏金淬火石 III');
  event.create('enhancement_universal_4').displayName('鎏金淬火石 IV').rarity('uncommon');
  event.create('enhancement_universal_5').displayName('鎏金淬火石 V').rarity('uncommon');
  event.create('enhancement_universal_6').displayName('鎏金淬火石 VI').rarity('uncommon');
  event.create('enhancement_universal_7').displayName('鎏金淬火石 VII').rarity('rare');
  event.create('enhancement_universal_8').displayName('鎏金淬火石 VIII').rarity('rare');
  event.create('enhancement_universal_9').displayName('鎏金淬火石 IX').rarity('rare');
  event.create('enhancement_universal_10').displayName('鎏金淬火石 X').rarity('epic');

  // 独立身份，不加入下界之星标签；补发不能成为配方材料来源。
  event.create('server_menu').displayName('薪火仪').rarity('uncommon');
  event.create('sealed_component').displayName('蜡封机械组件');
  event.create('resonant_mechanism').displayName('共鸣精密构件');
  event.create('mark_bone').displayName('骸骨印记');
  event.create('mark_rot').displayName('腐朽印记');
  event.create('mark_void').displayName('虚空印记');
  event.create('token_bone').displayName('骸骨讨伐令').rarity('rare');
  event.create('token_rot').displayName('腐朽讨伐令').rarity('rare');
  event.create('token_void').displayName('虚空讨伐令').rarity('rare');
  event.create('epoch_relic_1').displayName('初纪遗物·烬心').maxStackSize(1);
  event.create('tinder').displayName('火种');
  event.create('frost_lining').displayName('寒域内衬').rarity('uncommon');
});

StartupEvents.registry('block', event => {
  // 不给 .texture() 时按 kubejs:block/<id> 取图，自动生成 cube_all 模型。
  event.create('hearth').displayName('心火炉').stoneSoundType().hardness(3.5)
    .requiresTool(true).lightLevel(0.8)
    .tagBlock('minecraft:mineable/pickaxe');
});
