// 《薪火》全量客户端物品 Tooltip（数据驱动，自动同步 liandong_access.json 十阶准入）
// 规格依据：docs/改造/23a-菜单UX与交互重构细案.md §6.2–6.3、23e §2.4
var TOOLTIP_STAGE_LABELS = [
  '一阶·安身',
  '二阶·开拓',
  '三阶·精工',
  '四阶·启灵',
  '五阶·远征',
  '六阶·御能',
  '七阶·破界',
  '八阶·化境',
  '九阶·登极',
  '十阶·薪传'
];

function tooltipStageLabelOf(stageIdx) {
  var idx = Number(stageIdx);
  if (isNaN(idx) || idx < 0 || idx >= TOOLTIP_STAGE_LABELS.length) return null;
  return TOOLTIP_STAGE_LABELS[idx];
}

var TOOLTIP_ACCESS = null;
try {
  var tooltipAccessRaw = JsonIO.readString('kubejs/config/liandong_access.json');
  if (tooltipAccessRaw) TOOLTIP_ACCESS = JSON.parse(String(tooltipAccessRaw));
} catch (err) {
  TOOLTIP_ACCESS = null;
}
var TOOLTIP_IRON_SPELLS = (TOOLTIP_ACCESS && TOOLTIP_ACCESS.iron_spells) ? TOOLTIP_ACCESS.iron_spells : {};

ItemEvents.modifyTooltips(e => {

  // 1. 神化拆解精材真实用途说明（彻底取代旧版假淬炼误导提示）
  var SALVAGE_DESC = '§7神化拆解所得精材 · 可用于合成对应阶位淬火石';
  [
    'apotheosis:mysterious_scrap_metal',
    'apotheosis:timeworn_fabric',
    'apotheosis:luminous_crystal_shard',
    'apotheosis:arcane_sands'
  ].forEach(function (id) {
    e.add(id, [Text.of(SALVAGE_DESC)]);
  });

  // 2. 四系 40 种淬火石数据驱动精确双行 Tooltip（严格对齐 23a §6.2）
  var ROMANS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  var QUENCH_TIERS = [
    { lv: 1, rate: '100%', pity: 1, fee: 2 },
    { lv: 2, rate: '100%', pity: 1, fee: 3 },
    { lv: 3, rate: '100%', pity: 1, fee: 5 },
    { lv: 4, rate: '80%', pity: 5, fee: 8 },
    { lv: 5, rate: '70%', pity: 6, fee: 12 },
    { lv: 6, rate: '60%', pity: 7, fee: 18 },
    { lv: 7, rate: '50%', pity: 8, fee: 25 },
    { lv: 8, rate: '40%', pity: 9, fee: 35 },
    { lv: 9, rate: '35%', pity: 10, fee: 50 },
    { lv: 10, rate: '30%', pity: 10, fee: 70 }
  ];

  var QUENCH_FAMILIES = {
    attack: {
      flavor: function (lv) {
        if (lv <= 3) return '§7蕴含【赤焰·锋锐】之力的初阶晶石';
        if (lv <= 6) return '§7经千锤凝炼的【赤焰·锋锐】棱晶';
        if (lv <= 9) return '§7炽烈如熔心的【赤焰·锋锐】辉核';
        return '§7登峰造极的【赤焰·锋锐】至臻辉核';
      },
      usage: function (t) {
        if (t.lv <= 3) return '§e用途：锻造台将武器淬火至 +' + t.lv + '（100% 稳成，' + t.fee + ' 铜）';
        if (t.lv < 10) return '§e用途：武器淬火至 +' + t.lv + '（' + t.rate + '·' + t.pity + ' 次保底·' + t.fee + ' 铜，不掉级）';
        return '§e用途：武器淬火至 +10 圆满（' + t.rate + '·' + t.pity + ' 次保底·' + t.fee + ' 铜，不掉级）';
      }
    },
    defense: {
      flavor: function (lv) {
        if (lv <= 3) return '§7蕴含【苍铁·坚御】之力的初阶晶石';
        if (lv <= 6) return '§7沉厚如壁垒的【苍铁·坚御】棱晶';
        if (lv <= 9) return '§7坚不可摧的【苍铁·坚御】辉核';
        return '§7万钧难破的【苍铁·坚御】至臻辉核';
      },
      usage: function (t) {
        if (t.lv <= 3) return '§e用途：锻造台将护甲淬火至 +' + t.lv + '（100% 稳成，' + t.fee + ' 铜）';
        if (t.lv < 10) return '§e用途：护甲淬火至 +' + t.lv + '（' + t.rate + '·' + t.pity + ' 次保底·' + t.fee + ' 铜，不掉级）';
        return '§e用途：护甲淬火至 +10 圆满（' + t.rate + '·' + t.pity + ' 次保底·' + t.fee + ' 铜，不掉级）';
      }
    },
    magic: {
      flavor: function (lv) {
        if (lv <= 3) return '§7蕴含【星芒·奥法】之力的初阶晶石';
        if (lv <= 6) return '§7流转奥术辉光的【星芒·奥法】棱晶';
        if (lv <= 9) return '§7凝聚群星魔力的【星芒·奥法】辉核';
        return '§7辉映穹宇的【星芒·奥法】至臻辉核';
      },
      usage: function (t) {
        if (t.lv <= 3) return '§e用途：主手武器法强淬火至 +' + t.lv + '（100% 稳成，' + t.fee + ' 铜）';
        if (t.lv < 10) return '§e用途：主手武器法强淬火至 +' + t.lv + '（' + t.rate + '·' + t.pity + ' 次保底·' + t.fee + ' 铜）';
        return '§e用途：主手武器法强淬火至 +10 圆满（' + t.rate + '·' + t.pity + ' 次保底·' + t.fee + ' 铜，不掉级）';
      }
    },
    universal: {
      flavor: function (lv) {
        if (lv <= 3) return '§7百炼相融的【鎏金·万用】初阶晶石';
        if (lv <= 6) return '§7万法相通的【鎏金·万用】精雕棱晶';
        if (lv <= 9) return '§7圆融无碍的【鎏金·万用】璀璨辉核';
        return '§7包罗万象的【鎏金·万用】至臻辉核';
      },
      usage: function (t) {
        var rom = ROMANS[t.lv - 1];
        if (t.lv <= 3) return '§e用途：替代任意' + rom + '级专精石淬火至 +' + t.lv + '（100%·' + t.fee + ' 铜）';
        if (t.lv < 10) return '§e用途：替代任意' + rom + '级专精石冲 +' + t.lv + '（' + t.rate + '·' + t.pity + ' 次保底·' + t.fee + ' 铜，不掉级）';
        return '§e用途：替代任意X级专精石冲 +10 圆满（' + t.rate + '·' + t.pity + ' 次保底·' + t.fee + ' 铜，不掉级）';
      }
    }
  };

  Object.keys(QUENCH_FAMILIES).forEach(function (kind) {
    var fam = QUENCH_FAMILIES[kind];
    QUENCH_TIERS.forEach(function (t) {
      e.add('kubejs:enhancement_' + kind + '_' + t.lv, [
        Text.of(fam.flavor(t.lv)),
        Text.of(fam.usage(t))
      ]);
    });
  });

  // 3. 12 个自制核心物品双行 Tooltip
  var CORE_TOOLTIPS = {
    'kubejs:server_menu': [
      '§7掌心微暖的铜制星盘，映照十阶前路',
      '§e右键：打开薪火总枢  §7|  §e潜行右键锻造台：淬火炉台'
    ],
    'kubejs:tinder': [
      '§7从金铁与魔源中凝炼的一缕不灭微火',
      '§e用途：投入心火炉，长久温养自身体魄与技艺'
    ],
    'kubejs:hearth': [
      '§7铭刻薪火纹路的黑石炉灶，炉火经久不息',
      '§e用途：六阶·御能起可投入火种永久强化五系属性'
    ],
    'kubejs:sealed_component': [
      '§7浸过蜂蜡的精铁构件，防潮耐蚀',
      '§e用途：制造云端飞艇引擎、高阶器械与 V 级淬火石'
    ],
    'kubejs:resonant_mechanism': [
      '§7融合首领残响与魔源的精密齿轮心脏',
      '§e用途：铸造终极控制电路与高阶辉核淬火石的核心'
    ],
    'kubejs:mark_bone': [
      '§7枯骨战魂散落的冷白残印',
      '§e用途：集齐 6 枚合成「骸骨讨伐门」珍珠'
    ],
    'kubejs:mark_rot': [
      '§7腐朽亡灵凝结的暗绿残印',
      '§e用途：集齐 6 枚合成「腐朽讨伐门」珍珠'
    ],
    'kubejs:mark_void': [
      '§7虚空行者遗落的幽紫星印',
      '§e用途：集齐 6 枚合成「虚空讨伐门」珍珠'
    ],
    'kubejs:token_bone': [
      '§7通关骸骨讨伐门颁予的战功令牌',
      '§e用途：4 枚可合成神化镶孔符石，拓展装备宝石槽'
    ],
    'kubejs:token_rot': [
      '§7通关腐朽讨伐门颁予的战功令牌',
      '§e用途：4 枚可兑换遗物经验瓶，助力成长进阶'
    ],
    'kubejs:token_void': [
      '§7通关虚空讨伐门颁予的战功令牌',
      '§e用途：4 枚可兑换陈旧布匹，炼制中阶棱晶淬火石'
    ],
    'kubejs:epoch_relic_1': [
      '§7初纪三王陨落后凝成的不灭烬心',
      '§e用途：佩戴于纪元遗物饰品槽，铭刻十阶至高荣耀'
    ],
    'kubejs:frost_lining': [
      '§7取自霜魔心核的永冻结晶衬垫，触手生寒',
      '§e用途：于缝纫台缝入护甲内衬，强效抵御赤岩炎暑与下界酷热'
    ]
  };
  Object.keys(CORE_TOOLTIPS).forEach(function (id) {
    var lines = CORE_TOOLTIPS[id];
    e.add(id, [Text.of(lines[0]), Text.of(lines[1])]);
  });

  // 3b. 23d §6.1 跨模组核心产物双行 Tooltip（逐字照搬）
  var CROSS_MOD_TOOLTIPS = {
    'fluxnetworks:flux_core': [
      '§7以深渊余韵与原子合金锁住的跨界电枢',
      '§e用途：构筑八阶无线电网，令能量无视山海维度奔流'
    ],
    'ae2wtlib:wireless_universal_terminal': [
      '§7借风暴精华撕开晶网界限的掌中秘匣',
      '§e用途：八阶随身联通 ME 仓库，千里之外取物如探囊'
    ],
    'mekanism:digital_miner': [
      '§7融汇动力钻井精髓与先驱遗铁的自动勘矿巨械',
      '§e用途：八阶精准检索地脉矿藏，解放双手'
    ],
    'mowziesmobs:ice_crystal': [
      '§7取自霜魔心核的永冻结晶，触手生寒',
      '§e用途：抵御赤岩炎暑，或将法术冷却推向极致'
    ]
  };
  Object.keys(CROSS_MOD_TOOLTIPS).forEach(function (id) {
    var lines = CROSS_MOD_TOOLTIPS[id];
    e.add(id, [Text.of(lines[0]), Text.of(lines[1])]);
  });

  // 4. 初纪终极讨伐门四项核心筹备料追加金字标记
  [
    'create:precision_mechanism',
    'irons_spellbooks:arcane_ingot',
    'farmersdelight:steak_and_potatoes',
    'cataclysm:ignitium_ingot'
  ].forEach(function (id) {
    e.add(id, [Text.of('§6★ 初纪·终极讨伐门核心筹备料之一')]);
  });

  // 5. 温控料理与消暑饮品标签 Tooltip（cooling_drinks 标签随 W6 建好后自动生效）
  e.add('#liandong:warming_meals', [
    Text.of('§7热气腾腾的暖身佳肴，抵御凛冽风霜'),
    Text.of('§e效果：食用后御寒保暖 10 分钟（霜瘴原必备）')
  ]);
  var COOLING_TAG = '#liandong:' + 'cooling_drinks';
  e.add(COOLING_TAG, [
    Text.of('§7清凉解暑的冰爽饮品，抚平炽烈燥热'),
    Text.of('§e效果：饮用后清凉消暑（赤岩裂谷与下界必备）')
  ]);

  // 6. 十阶设备/装备/魔符/法术卷轴/维度准入动态自动同步（直读 liandong_access.json，零侵入扩展）
  var access = TOOLTIP_ACCESS;
  if (access) {
    // 6a. 设备与装备阶位锁（合并去重取最高要求阶位）
    var itemStageMap = {};
    var groups = Array.isArray(access.items) ? access.items : [];
    groups.forEach(function (group) {
      if (!group || !Array.isArray(group.ids)) return;
      var req = Number(group.required_stage);
      if (isNaN(req)) return;
      group.ids.forEach(function (id) {
        if (typeof id !== 'string' || !id) return;
        if (itemStageMap[id] === undefined || req > itemStageMap[id]) {
          itemStageMap[id] = req;
        }
      });
    });

    // 6b. 新生魔艺魔符阶位锁
    var arsParts = access.ars_parts || {};
    Object.keys(arsParts).forEach(function (partId) {
      var rule = arsParts[partId];
      if (!rule) return;
      var req = Number(rule.required_stage);
      if (isNaN(req)) return;
      if (itemStageMap[partId] === undefined || req > itemStageMap[partId]) {
        itemStageMap[partId] = req;
      }
    });

    Object.keys(itemStageMap).forEach(function (id) {
      var label = tooltipStageLabelOf(itemStageMap[id]);
      if (label) {
        try {
          e.add(id, [Text.gold('[需' + label + '启用]')]);
        } catch (_) {}
      }
    });

    // 6c. 铁魔法卷轴动态法术准入标签（KubeJS 7 dynamicTooltips）
    if (Object.keys(TOOLTIP_IRON_SPELLS).length > 0) {
      e.modify('irons_spellbooks:scroll', function (tooltip) {
        tooltip.dynamic('xinhuo_iron_scroll_stage');
      });
    }

    // 6d. 维度核心开启物联动提示（自动感知 liandong_access.json 的 dimensions 配置）
    var DIM_KEYS = {
      'undergarden:undergarden': { item: 'undergarden:catalyst', name: '幽暗花园' },
      'minecraft:the_end': { item: 'minecraft:ender_eye', name: '末地' }
    };
    var dims = access.dimensions || {};
    Object.keys(DIM_KEYS).forEach(function (dimId) {
      var rule = dims[dimId];
      if (!rule) return;
      var label = tooltipStageLabelOf(rule.required_stage);
      if (label) {
        var meta = DIM_KEYS[dimId];
        e.add(meta.item, [Text.gold('[踏入' + meta.name + '需' + label + ']')]);
      }
    });
  }
});

if (Object.keys(TOOLTIP_IRON_SPELLS).length > 0) {
  ItemEvents.dynamicTooltips('xinhuo_iron_scroll_stage', function (e) {
    try {
      var item = e.item;
      var rawComp = '';
      if (item && item.componentString) rawComp = String(item.componentString);
      else if (item && typeof item.getComponents === 'function') rawComp = String(item.getComponents());
      else if (item && item.components) rawComp = String(item.components);
      if (!rawComp) return;
      var matches = rawComp.match(/irons_spellbooks:[a-z0-9_]+/g);
      if (!matches) return;
      var maxReq = -1;
      for (var i = 0; i < matches.length; i++) {
        var rule = TOOLTIP_IRON_SPELLS[matches[i]];
        if (rule && !isNaN(Number(rule.required_stage))) {
          maxReq = Math.max(maxReq, Number(rule.required_stage));
        }
      }
      var label = tooltipStageLabelOf(maxReq);
      if (label) {
        e.add([Text.gold('[需' + label + '启用]')]);
      }
    } catch (err) {
      // 忽略无法解析的自定义卷轴组件，避免客户端渲染异常
    }
  });
}
