// 阶段 4：只增加两个中间件，材质复用已入包资源。
StartupEvents.registry('item', event => {
  event.create('sealed_component').displayName('蜡封机械组件').texture('create:item/brass_hand');
  event.create('resonant_mechanism').displayName('共鸣精密构件').texture('create:item/precision_mechanism');
});
