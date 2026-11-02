// 使用Vinery自己的不可变数据组件更新上限，保留酒种、酿造日和窖藏进度。
// 老酒瓶保存了创建时的上限，只改配置不足以约束旧库存。
function ldLimitWine(stack) {
 if(stack.isEmpty()||String(stack.id).indexOf('vinery:')!==0)return false;
 var Components=Java.loadClass('net.satisfy.vinery.core.registry.DataComponentRegistry');
 var type=Components.WINE_YEAR.get(),c=stack.get(type);
 if(c===null||c.maxLevel()<=1&&c.maxDuration()<=6000)return false;
 stack.set(type,{brewedDay:c.brewedDay(),daysPerYear:c.daysPerYear(),yearsPerEffectLevel:c.yearsPerEffectLevel(),startDuration:c.startDuration(),durationPerYear:c.durationPerYear(),maxDuration:Math.min(6000,c.maxDuration()),maxLevel:Math.min(1,c.maxLevel()),storedDays:c.storedDays(),storedSince:c.storedSince(),bonusDays:c.bonusDays(),storageRate:c.storageRate()});
 return true;
}
PlayerEvents.inventoryChanged(e=>ldLimitWine(e.item));
PlayerEvents.loggedIn(e=>{
 var inv=e.player.getInventory();
 for(var i=0;i<inv.getContainerSize();i++)ldLimitWine(inv.getItem(i));
});
ItemEvents.rightClicked(e=>ldLimitWine(e.item));
