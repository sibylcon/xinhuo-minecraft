// PHASES: run
// X4 全量台账：从运行中的服务端导出真实注册表（静态扫 models 会把贴图变体算成物品）。只读，产物 kubejs/exported/x4dump.json。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '';
    var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var DC = Java.loadClass('net.minecraft.core.component.DataComponents');
    var kinds = {};
    ['ArmorItem', 'SwordItem', 'DiggerItem', 'TieredItem', 'BowItem', 'CrossbowItem', 'TridentItem', 'ShieldItem', 'BucketItem', 'SpawnEggItem',
     'PotionItem', 'BlockItem', 'ProjectileWeaponItem', 'ArrowItem', 'SmithingTemplateItem', 'EnchantedBookItem'].forEach(n => {
      try { kinds[n] = Java.loadClass('net.minecraft.world.item.' + n); } catch (err) { notes['缺类' + n] = String(err); }
    });
    try {
      var items = [], tick = 0;
      Reg.ITEM.forEach(it => {
        var id = String(Reg.ITEM.getKey(it)), r = {id: id}, k = [];
        for (var n in kinds) if (it instanceof kinds[n]) k.push(n);
        r.k = k;
        if (it instanceof kinds.BlockItem) r.b = String(Reg.BLOCK.getKey(it.getBlock()));
        var st = it.getDefaultInstance();
        var food = st.get(DC.FOOD);
        if (food) r.f = food.nutrition();
        if (st.has(DC.JUKEBOX_PLAYABLE)) r.disc = 1;
        if (st.has(DC.TOOL)) r.tool = 1;
        if (st.has(DC.MAX_DAMAGE)) r.dmg = Number(st.get(DC.MAX_DAMAGE));
        r.st = st.getMaxStackSize();
        var tags = [];
        it.builtInRegistryHolder().tags().forEach(t => tags.push(String(t.location())));
        r.t = tags;
        items.push(r);
      });
      var pool = {}, table = [];
      var intern = ing => {
        var ids = [];
        var arr = ing.getStackArray();
        for (var j = 0; j < arr.length; j++) { var x = String(arr[j].id); if (ids.indexOf(x) < 0) ids.push(x); }
        ids.sort();
        var key = ids.join(' ');
        if (!(key in pool)) { pool[key] = table.length; table.push(key); }
        return pool[key];
      };
      var recipes = [], failed = 0;
      server.recipeManager.getRecipes().forEach(h => {
        var r = {id: String(h.id()), ty: String(Reg.RECIPE_TYPE.getKey(h.value().getType())), i: [], o: null, n: 1};
        try { h.value().getIngredients().forEach(ing => { if (!ing.isEmpty()) r.i.push(intern(ing)); }); } catch (err) { r.ie = 1; failed++; notes.ierr = String(err); }
        try {
          var out = h.value().getResultItem(server.registryAccess());
          if (out && !out.isEmpty()) { r.o = String(out.id); r.n = out.getCount(); }
        } catch (err) { r.oe = 1; }
        recipes.push(r);
      });
      var blocks = [];
      Reg.BLOCK.forEach(b => blocks.push(String(Reg.BLOCK.getKey(b))));
      var entities = [];
      Reg.ENTITY_TYPE.forEach(b => entities.push(String(Reg.ENTITY_TYPE.getKey(b))));
      JsonIO.write('kubejs/exported/x4dump.json', {items: items, recipes: recipes, ingredients: table, blocks: blocks, entities: entities});
      checks['物品导出'] = items.length > 5000;
      checks['配方导出'] = recipes.length > 5000;
      notes.counts = [items.length, recipes.length, table.length, blocks.length, entities.length, failed];
      notes.sample = items[0];
    } catch (err) { error = String(err) + ' ' + (err.stack || ''); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
