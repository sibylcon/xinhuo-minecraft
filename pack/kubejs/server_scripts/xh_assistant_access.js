// 工坊助手名额：本人综合等级与已领取收藏档位共同解锁；失去资格不抹除原库存。
ServerEvents.loaded(e => {
  var Access=Java.loadClass('cn.xinhuo.region.WorkshopAssistantAccess');
  var FunctionType=Java.loadClass('java.util.function.Function');
  var Integer=Java.loadClass('java.lang.Integer');
  Access.install(new FunctionType({apply:function(p){
    try {
      var level=Number(LDLevel.level(p));
      if(!Number.isInteger(level)||level<1||level>300)return Integer.valueOf(0);
      var data=p.getPersistentData();
      if(data.contains('liandong_col_claimed')&&!data.contains('liandong_col_claimed',10))return Integer.valueOf(0);
      var claimed=data.getCompound('liandong_col_claimed'),points=0;
      LDCollections.cfg.collections.forEach(c=>{
        if(claimed.contains(c.id)&&!claimed.contains(c.id,3))throw Error('收藏类型不可核');
        var tier=Number(claimed.getInt(c.id));
        if(!Number.isInteger(tier)||tier<0||tier>c.tiers.length)throw Error('收藏档位不可核');
        points+=tier;
      });
      return Integer.valueOf(Math.min(12,1+Math.min(Math.floor(level/40),Math.floor(points/5))));
    } catch(err) { return Integer.valueOf(0); }
  }}));
});
