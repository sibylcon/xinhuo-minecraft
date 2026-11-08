// 战力上限：按 config/liandong_power_caps.json 改物品默认属性的数值（只改数，不加不删属性）。
// 这些物品的属性都写在物品默认组件里（javap 核过，没有动态生成），已有的物品也跟着变。
(function () {
  const caps = JsonIO.read('kubejs/config/liandong_power_caps.json').items;
  const Modifier = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier');
  const Mods = Java.loadClass('net.minecraft.world.item.component.ItemAttributeModifiers');
  ItemEvents.modification(event => {
    Object.keys(caps).forEach(id => {
      const want = caps[id];
      event.modify(id, it => {
        const old = it.attributeModifiers;
        const src = old.modifiers();
        const b = Mods.builder();
        let hit = 0;
        for (let i = 0; i < src.size(); i++) {
          var en = src.get(i);
          var key = String(en.attribute().getRegisteredName());
          var m = en.modifier();
          if (want[key] !== undefined && String(m.operation().name()) == 'ADD_VALUE') {
            b.add(en.attribute(), new Modifier(m.id(), want[key], m.operation()), en.slot());
            hit++;
          } else {
            b.add(en.attribute(), m, en.slot());
          }
        }
        // setAttributeModifiers 有 ItemAttributeModifiers 与 List<Entry> 两个重载，Rhino 只认 List，传 Java 列表。
        it.setAttributeModifiers(b.build().modifiers());
        console.info('[联动] 战力上限 ' + id + ' 改 ' + hit + ' 项');
      });
    });
  });
})();
