// 仅监听兼容层确认的水中鱼获分支；不推断鱼已被拾取。
NativeEvents.onEvent(Java.loadClass('cn.xinhuo.region.FishingGrowthEvent'), e => LDLevel.fishingActivity(e));
