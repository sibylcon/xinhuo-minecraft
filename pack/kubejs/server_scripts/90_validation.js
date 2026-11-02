// 对最终 RecipeManager 与 Almost Unified 运行态做校验；结果用于部署验收。
ServerEvents.afterRecipes(event => {
  const catalog = JsonIO.read('kubejs/config/liandong_recipes.json');
  const checks = {};
  Object.keys(catalog.recipes).forEach(id => { checks[id] = event.countRecipes({id: id}) === 1; });
  catalog.removed.forEach(id => {
    if (!catalog.recipes[id]) checks['removed/' + id] = event.countRecipes({id: id}) === 0;
  });
  checks['salt_target'] = AlmostUnified.getTagTargetItem('c:dusts/salt').id === 'mekanism:salt';
  checks['dough_target'] = AlmostUnified.getTagTargetItem('c:foods/dough/wheat').id === 'farmersdelight:wheat_dough';
  const tagSamples = {
    'liandong:raw_hides': 'butchery:cow_skin',
    'liandong:wax': 'productivebees:wax',
    'liandong:boss_catalysts': 'twilightforest:fiery_blood',
    'liandong:arcane_fish': 'tide:lapis_lanternfish',
    'c:salt': 'mekanism:salt',
    'forge:salt': 'mekanism:salt'
  };
  Object.keys(tagSamples).forEach(tag => {
    checks['tag/' + tag] = Ingredient.of('#' + tag).test(Item.of(tagSamples[tag]));
  });
  const failed = Object.keys(checks).filter(key => !checks[key]);
  JsonIO.write('kubejs/exported/liandong-runtime-audit.json', {checks: checks, failed: failed});
  if (failed.length) console.error('[联动验收] 未通过：' + failed.join(', '));
  else console.info('[联动验收] 全部通过，共 ' + Object.keys(checks).length + ' 项（配方、旧路线移除、材料统一）');
});
