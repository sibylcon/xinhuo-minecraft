// 配方清单以 config/liandong_recipes.json 为唯一来源。
// event.custom 的格式逐个核对当前官方 jar，并在完整本地服执行解码验证。
ServerEvents.recipes(event => {
  const catalog = JsonIO.read('kubejs/config/liandong_recipes.json');
  catalog.removed.forEach(id => event.remove({id: id}));
  Object.keys(catalog.recipes).forEach(id => event.custom(catalog.recipes[id]).id(id));
  console.info('[联动] 已注册 ' + Object.keys(catalog.recipes).length + ' 条配方，替换 ' + catalog.removed.length + ' 条原配方');
});
