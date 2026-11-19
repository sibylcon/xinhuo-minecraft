// 把本人已确认的图志条目编成原版成书；不读取他人记录或公开坐标。
var XHAtlasPublication = (() => {
  var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
  var Items = Java.loadClass('net.minecraft.world.item.Items');
  var Slot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
  var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
  var Content = Java.loadClass('net.minecraft.world.item.component.WrittenBookContent');
  var Filterable = Java.loadClass('net.minecraft.server.network.Filterable');
  var ArrayList = Java.loadClass('java.util.ArrayList');
  var Identity = Java.loadClass('java.util.IdentityHashMap');
  var sections = {
    'twilightforest:naga_courtyard': {name:'娜迦庭院', text:'空旷庭院适合观察走位与退路。娜迦鳞片可用于原生装备，获取仍要自行面对危险。'},
    'twilightforest:lich_tower': {name:'巫妖塔', text:'塔内楼层和视野影响行动。书房可能找到奥术精华，可留作法师装备或墨水；战利品不保证。'},
    'twilightforest:dark_tower': {name:'黑暗高塔', text:'高处注意火球与坠落，恶魂陷阱需原生充能。炽热之泪可用于装备与工坊，战利品不保证。'}
  };
  var themes = {
    court_tower: {title:'薪火·庭塔考察', name:'庭院与巫妖塔', ids:['twilightforest:naga_courtyard','twilightforest:lich_tower'],
      comparison:'庭院以开阔视野和退路为观察重点；巫妖塔需要关注楼层与视线。前者便于规划地面路线，后者适合逐层考察。'},
    twin_towers: {title:'薪火·双塔考察', name:'巫妖塔与黑暗高塔', ids:['twilightforest:lich_tower','twilightforest:dark_tower'],
      comparison:'巫妖塔重在室内楼层与视线；黑暗高塔还须留意高处坠落与火球。两处的备战与退路应分别规划。'}
  };
  function same(a,b) { var m=new Identity(); m.put(a,true); return m.containsKey(b); }
  function compile(p,draft,theme) {
    if (!XHFieldAtlas.real(p)) throw Error('本人当前不可出版');
    if (!Array.isArray(draft) || draft.length < 1 || draft.length > 3) throw Error('请选一至三条本人记录');
    if (theme && !themes[theme]) throw Error('未知主题，未出版');
    if (theme) {
      var required=themes[theme].ids;
      if (draft.length !== 2 || required.some(function(id) { return !draft.some(function(s) { return s && s.id === id; }); }))
        throw Error('主题须选录各一条指定遗迹记录，不能多选');
    }
    var seen={}, chapters=[];
    draft.forEach(function(s) {
      if (!s || typeof s.id !== 'string' || !sections[s.id] || typeof s.key !== 'string' ||
          typeof s.mark !== 'string' || typeof s.time !== 'number') throw Error('选录已失效，请重新选择');
      if (seen[s.key]) throw Error('同一记录不能重复选录');
      seen[s.key]=true;
      var rows=XHFieldAtlas.list(p,s.id), row=null;
      rows.forEach(function(r) { if (r.key === s.key) row=r; });
      if (!row || row.mark !== s.mark || row.time !== s.time) throw Error('图志记录已变化，请取消后重新选录');
      var date;
      try { date=new Date(row.time).toISOString().slice(0,10); }
      catch (err) { throw Error('到访日期无法读取，未出版'); }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('到访日期超出可出版范围');
      var info=sections[s.id];
      chapters.push({name:info.name,date:date,mark:row.mark,text:info.text});
    });
    return chapters;
  }
  function book(chapters,theme) {
    var pages=new ArrayList();
    var t=theme ? themes[theme] : null;
    pages.add(Filterable.passThrough(Text.of(t ? (t.title+'\n\n主题：'+t.name+'\n\n到访与计划不证明击败首领、清理遗迹或取得战利品。') : '薪火·暮色考察\n\n实地探险图册\n\n本册为本人到访记录与计划，不证明击败首领、清理遗迹或取得战利品。')));
    if (t) pages.add(Filterable.passThrough(Text.of('主题比较\n\n'+t.comparison+'\n\n本册仅作观察与回访计划，并非通关证明。')));
    chapters.forEach(function(c,i) {
      pages.add(Filterable.passThrough(Text.of('第'+(i+1)+'章 '+c.name+'\n到访：'+c.date+' UTC\n计划：'+c.mark+'\n\n'+c.text)));
    });
    var result=new Stack(Items.WRITTEN_BOOK);
    result.set(Components.WRITTEN_BOOK_CONTENT,new Content(Filterable.passThrough(t ? t.title : '薪火·暮色考察'),'薪火考察',0,pages,true));
    return result;
  }
  function publish(p,draft,stillLive,theme) {
    var phase='准备';
    try {
      if (!stillLive() || !XHFieldAtlas.real(p)) throw Error('菜单已失效，未出版');
      var held=p.getItemBySlot(Slot.MAINHAND), selected=Number(p.getInventory().selected);
      if (!isFinite(selected) || selected < 0 || selected > 8 || selected !== Math.floor(selected) ||
          held.isEmpty() || Number(held.getCount()) !== 1 || !Stack.isSameItemSameComponents(held,Item.of('minecraft:writable_book')))
        throw Error('请在主手持一册无内容、默认组件的书与笔；旧书不会消耗');
      var chapters=compile(p,draft,theme), output=book(chapters,theme);
      // 同一服务端调用内重新验证本人、菜单、记录、选中槽和原物品身份/全部组件。
      if (!stillLive() || !XHFieldAtlas.real(p) || Number(p.getInventory().selected) !== selected ||
          !same(held,p.getItemBySlot(Slot.MAINHAND)) || Number(held.getCount()) !== 1 ||
          !Stack.isSameItemSameComponents(held,Item.of('minecraft:writable_book')))
        throw Error('本人或主手已变化，未出版');
      compile(p,draft,theme);
      phase='提交中';
      p.setItemInHand(Hand.MAIN_HAND,output);
      phase='已出版';
      return theme ? '已将主手空白书与笔变为主题合集；可自行放到讲台' : '已将主手空白书与笔变为探险图册；可自行放到讲台';
    } catch (err) {
      if (phase === '提交中' || phase === '已出版') {
        console.error('[实地图册] 出版提交状态不确定：'+err);
        throw Error('出版状态不确定，请先检查主手，不要重复操作');
      }
      throw err;
    }
  }
  return {compile:compile,publish:publish,themes:themes};
})();
