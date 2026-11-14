// PHASES: setup,wait:6,prepare,wait:2,spawn_prepare,wait:2,spawnchecks,travel,wait:3,walk,wait:15,combat,wait:3,structure_find,wait:6,structure_walk,wait:30,structure_open,tier_two,cross_damage,wait:2,cross_pickup,return_home,wait:3,finish
// Sol独立复跑，保留作者原断言并核地表准备传送确认。能力夹具：仅准备硬币和显式生成原因；不能作为自然开局或自然刷怪证据。
var XH6Test = {p:null,conn:null,heartbeat:null,move:null,mobs:[],forced:[],oldEnabled:null,errors:[],observeSpawn:false,observedSpawn:null};
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST,
  Java.loadClass('net.neoforged.neoforge.event.entity.living.FinalizeSpawnEvent'), e => {
    if (XH6Test.observeSpawn) XH6Test.observedSpawn={mob:e.getEntity(),cancelled:e.isSpawnCancelled(),id:String(e.getEntity().type)};
  });
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST,
  Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDropsEvent'), e => {
    if (XH6Test.crossUuid && String(e.getEntity().uuid)===XH6Test.crossUuid) {
      var rows=[];e.getDrops().forEach(item=>rows.push({id:String(item.getItem().id),source:String(item.persistentData.getString('xh6_hunting_drop_v1'))}));
      XH6Test.crossDrops=rows;
    }
  });
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String'))),server=ctx.source.server;
      var checks={},notes={},error='',p=XH6Test.p,world=XH6Test.world;
      var Menus=Java.loadClass('cn.xinhuo.compat.ServerMenus');
      try {
        if (phase === 'setup') {
          var found=null; server.getAllLevels().forEach(l => { if(String(l.dimension)==='liandong:hunting') found=l; });
          XH6Test.world=found; checks['猎场维度已注册']=!!found;
          if (!found) throw Error('猎场维度未注册');
          var Pos=Java.loadClass('net.minecraft.core.BlockPos');
          ['hunting_1','hunting_2'].forEach(id => {
            var d=LDServices.cfg.services[id].destination, cx=Math.floor(d.x/16),cz=Math.floor(d.z/16);
            for(var x=-1;x<=1;x++) for(var z=-1;z<=1;z++) { found.setChunkForced(cx+x,cz+z,true); XH6Test.forced.push([cx+x,cz+z]); }
          });
          // 远离玩家的出生反证区块须提前强载，等原生 tick 将实体 section 标为可见。
          [[-220,100],[-220,112],[220,100]].forEach(q => {
            var cx=Math.floor(q[0]/16),cz=Math.floor(q[1]/16);
            found.setChunkForced(cx,cz,true); XH6Test.forced.push([cx,cz]);
          });
          XH6Test.p=LDTest.online(server,{stayInWorld:true,tickConnection:true});
          XH6Test.conn=XH6Test.p.connection.getConnection();
          checks['真实服务端玩家连接已建立']=!!XH6Test.p && XH6Test.conn.isConnected();
        } else if (phase === 'prepare') {
          p=LDTest.relogin(server,p); XH6Test.p=p;
          p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL); p.initInventoryMenu();
          checks['普通在线生存角色']=!p.isCreative()&&!p.isSpectator()&&server.getPlayerList().getPlayers().contains(p);
          XH6Test.home={dim:String(p.serverLevel().dimension),x:Number(p.getX()),y:Number(p.getY()),z:Number(p.getZ())};
          XH6Test.homeSet=server.getCommands().performPrefixedCommand(p.createCommandSourceStack(),'sethome home');
          XH6Test.oldEnabled={one:LDServices.cfg.services.hunting_1.enabled,two:LDServices.cfg.services.hunting_2.enabled};
          checks['本地配置两路服务已启用']=XH6Test.oldEnabled.one===true&&XH6Test.oldEnabled.two===true;
          LDServices.cfg.services.hunting_1.enabled=true; LDServices.cfg.services.hunting_2.enabled=true;
          p.getInventory().clearContent(); p.getInventory().setItem(0,Item.of('lightmanscurrency:coin_gold',2));
          XH6Test.before=Number(LDShop.balance(LDShop.snapshot(p)));
          var point=LDServices.cfg.services.hunting_1.destination, Pos=Java.loadClass('net.minecraft.core.BlockPos');
          var feet=new Pos(point.x,point.y,point.z), face=Java.loadClass('net.minecraft.core.Direction');
          checks['实际落点有实心地面和两格空气']=world.getBlockState(feet.below()).isFaceSturdy(world,feet.below(),face.UP)
            &&world.getBlockState(feet).isAir()&&world.getBlockState(feet.above()).isAir();
          var s1=Java.loadClass('cn.xinhuo.region.RegionRules').regionAt(world,feet);
          var point2=LDServices.cfg.services.hunting_2.destination, feet2=new Pos(point2.x,point2.y,point2.z);
          var s2=Java.loadClass('cn.xinhuo.region.RegionRules').regionAt(world,feet2);
          checks['两落点绑定不同正式区档']=!!s1&&!!s2&&String(s1.getString('region'))==='hunting_1'
            &&String(s1.getString('tier'))==='HAVEN'&&String(s2.getString('region'))==='hunting_2'&&String(s2.getString('tier'))==='HAVEN';
          checks['一阶不能报价二区']=LDLevel.stage(p)===0&&!LDServices.preview(p,'hunting_2').available;
          XH6Test.quote=LDServices.preview(p,'hunting_1').cost;
          var KO=Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var KI=Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PO=Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PI=Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH6Test.heartbeat={active:true,seen:{},positions:{},error:null};
          XH6Test.scan=function(){
            var h=XH6Test.heartbeat;if(!h.active)return;
            try { var latest=null;
              var inspect=function(packet){
                if(packet instanceof PO)latest=Number(packet.getId());
                else if(packet instanceof KO){var id=String(packet.getId());if(!h.seen[id]){h.seen[id]=true;XH6Test.p.connection.handleKeepAlive(new KI(packet.getId()));}}
                else if(packet instanceof Bundle){var it=packet.subPackets().iterator();while(it.hasNext())inspect(it.next());}
              };
              var it=XH6Test.conn.channel().outboundMessages().iterator();while(it.hasNext())inspect(it.next());
              if(latest!==null&&!h.positions[String(latest)]){h.positions[String(latest)]=true;XH6Test.p.connection.handleAcceptTeleportPacket(new PI(latest));}
            }catch(err){h.error=String(err);h.active=false;}
          };
          XH6Test.pulse=function(){if(XH6Test.heartbeat.active){XH6Test.scan();if(XH6Test.heartbeat.active)server.scheduleInTicks(20,XH6Test.pulse);}};
          server.scheduleInTicks(20,XH6Test.pulse);
        } else if (phase === 'spawn_prepare') {
          var Type=Java.loadClass('net.minecraft.world.entity.EntityType'), Spawn=Java.loadClass('net.minecraft.world.entity.MobSpawnType');
          var Pos=Java.loadClass('net.minecraft.core.BlockPos'), Box=Java.loadClass('net.minecraft.world.phys.AABB');
          var MobClass=Java.loadClass('net.minecraft.world.entity.Mob');
          var cases=[
            {name:'马允许出生',type:'HORSE',id:'minecraft:horse',x:-220,z:100,allow:true},
            {name:'牛允许出生',type:'COW',id:'minecraft:cow',x:-220,z:104,allow:true},
            {name:'一区名单僵尸允许出生',type:'ZOMBIE',id:'minecraft:zombie',x:-220,z:108,allow:true},
            {name:'一区名单外骷髅被拦截',type:'SKELETON',id:'minecraft:skeleton',x:-220,z:112,allow:false},
            {name:'二区名单骷髅允许出生',type:'SKELETON',id:'minecraft:skeleton',x:220,z:100,allow:true},
            {name:'二区名单外僵尸被拦截',type:'ZOMBIE',id:'minecraft:zombie',x:220,z:104,allow:false},
            {name:'安全落点怪物被拦截',type:'ZOMBIE',id:'minecraft:zombie',x:-128,z:0,allow:false}
          ];
          XH6Test.spawnRows=[];
          cases.forEach(row => {
            world.getChunk(Math.floor(row.x/16),Math.floor(row.z/16));
            XH6Test.observedSpawn=null; XH6Test.observeSpawn=true;
            var spawned=null;
            try { spawned=Type[row.type].spawn(world,new Pos(row.x,64,row.z),Spawn.NATURAL);if(spawned)spawned.setNoAi(true); }
            finally { XH6Test.observeSpawn=false; }
            var seen=XH6Test.observedSpawn, present=false;
            if(seen && seen.id===row.id) {
              var uuid=String(seen.mob.uuid);
              world.getEntitiesOfClass(MobClass,new Box(row.x-1,63,row.z-1,row.x+2,68,row.z+2)).forEach(m => {
                if(String(m.uuid)===uuid) present=true;
              });
              XH6Test.mobs.push(seen.mob);
            }
            row.seen=seen;row.spawned=spawned;row.presentImmediately=present;XH6Test.spawnRows.push(row);
            notes[row.name]={event:!!seen,id:seen&&seen.id,cancelled:seen&&seen.cancelled,presentImmediately:present};
          });
          checks['出生反证已准备并等待实体索引可见']=XH6Test.spawnRows.length===7;
        } else if (phase === 'spawnchecks') {
          var MobClass=Java.loadClass('net.minecraft.world.entity.Mob'),Box=Java.loadClass('net.minecraft.world.phys.AABB');
          XH6Test.spawnRows.forEach(row=>{
            var seen=row.seen,present=false,live=null;
            if(seen){
              live=seen.mob;
              world.getEntitiesOfClass(MobClass,new Box(row.x-1,63,row.z-1,row.x+2,68,row.z+2)).forEach(m=>{
                if(String(m.uuid)===String(seen.mob.uuid))present=true;
              });
            }
            checks[row.name]=!!seen&&seen.id===row.id&&seen.cancelled===!row.allow&&present===row.allow;
            notes[row.name]={event:!!seen,id:seen&&seen.id,cancelled:seen&&seen.cancelled,present:present,
              presentImmediately:row.presentImmediately,returned:row.spawned?String(row.spawned.uuid):null,
              observed:seen?String(seen.mob.uuid):null,observedObjectAlive:!!live&&live.isAlive(),observedTicks:seen?Number(seen.mob.tickCount):null,
              position:seen?[Number(seen.mob.getX()),Number(seen.mob.getY()),Number(seen.mob.getZ())]:null,
              removed:seen?seen.mob.isRemoved():null,removal:seen?String(seen.mob.getRemovalReason()):null};
          });
          notes['出生反证范围']='原生EntityType.spawn显式NATURAL触发实际事件，出生后仅禁AI防观察间移动，隔原生tick查原范围/UUID和移除原因；不证明无干预自然刷怪。';
        } else if (phase === 'travel') {
          var Click=Java.loadClass('net.minecraft.world.inventory.ClickType');
          LDGui.open(p,'services'); Menus.click(p,13,0,Click.PICKUP); Menus.click(p,29,0,Click.PICKUP);
          XH6Test.scan(); if(p.isChangingDimension())p.hasChangedDimension();
          var receipt=LDServices.receipt(p),after=Number(LDShop.balance(LDShop.snapshot(p)));
          checks['本人菜单确认付款并进入一区']=String(p.serverLevel().dimension)==='liandong:hunting'&&!!receipt&&receipt.state==='delivered'&&receipt.key==='hunting_1';
          checks['实际费用与原服务报价一致']=XH6Test.before-after===XH6Test.quote;
          checks['传送本身未签发探索']=!XHTrial.progress(p).exploration;
          notes['旅行收据']={before:XH6Test.before,after:after,quote:XH6Test.quote,receipt:receipt};
        } else if (phase === 'walk') {
          XH6Test.scan(); if(p.isChangingDimension())p.hasChangedDimension();
          var Move=Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
          var sx=Number(p.getX()),sy=Number(p.getY()),sz=Number(p.getZ());
          XH6Test.move={frame:0,active:true,error:null,start:sx,end:sx};
          XH6Test.step=function(){var m=XH6Test.move;if(!m.active)return;
            try { m.frame++; p.connection.handleMovePlayer(new Move(sx+m.frame*0.2,sy,sz,true));m.end=Number(p.getX());
              if(m.frame<240)server.scheduleInTicks(1,XH6Test.step);else m.active=false;
            }catch(err){m.error=String(err);m.active=false;}
          };server.scheduleInTicks(1,XH6Test.step);
          checks['已开始逐tick发送真实移动包']=true;
        } else if (phase === 'combat') {
          XH6Test.scan(); notes['服务端实际移动']=XH6Test.move;
          checks['移动包被接受并产生个人探索']=!!XH6Test.move&&!XH6Test.move.active&&!XH6Test.move.error
            &&XH6Test.move.end-XH6Test.move.start>40&&XHTrial.progress(p).exploration;
          var Type=Java.loadClass('net.minecraft.world.entity.EntityType'),Spawn=Java.loadClass('net.minecraft.world.entity.MobSpawnType');
          var Pos=Java.loadClass('net.minecraft.core.BlockPos'),Hand=Java.loadClass('net.minecraft.world.InteractionHand');
          var x=Math.floor(Number(p.getX()))+1,z=Math.floor(Number(p.getZ())),y=Math.floor(Number(p.getY()));
          p.setItemInHand(Hand.MAIN_HAND,Item.of('minecraft:iron_sword'));
          var made=0,killed=0;
          for(var i=0;i<3;i++){
            var mob=Type.ZOMBIE.spawn(world,new Pos(x,y,z),Spawn.NATURAL);
            if(!mob)continue; made++; XH6Test.mobs.push(mob); mob.setNoAi(true); mob.setHealth(0.001);
            p.resetAttackStrengthTicker(); p.attack(mob); if(Number(mob.getHealth())<=0)killed++;
          }
          checks['本人三次真实攻击致死']=made===3&&killed===3;
          notes['怪物夹具']='显式指定NATURAL，不能证明自然刷怪或自然生存路线。';
        } else if (phase === 'structure_find') {
          var Tag=Java.loadClass('net.minecraft.tags.TagKey'), Reg=Java.loadClass('net.minecraft.core.registries.Registries');
          var RL=Java.loadClass('net.minecraft.resources.ResourceLocation'), Pos=Java.loadClass('net.minecraft.core.BlockPos');
          var seed=String(world.getSeed());
          var near=world.findNearestMapStructure(Tag.create(Reg.STRUCTURE,RL.parse('liandong:hunting_ruin')),new Pos(-1024,64,0),64,false);
          notes['世界种子与自然定位']={seed_js_approx:seed,说明:'Rhino数值可能丢失64位种子低位；精确值须从源世界level.dat的NBT Long读取。',pos:near?[near.x,near.y,near.z]:null};
          checks['自然定位到一区结构']=!!near && !!XHHunting.area(world,near) && XHHunting.area(world,near).id==='hunting_1';
          if(near) {
            XH6Test.structure=near;
            var cx=Math.floor(Number(near.x)/16),cz=Math.floor(Number(near.z)/16);
            for(var dx=-2;dx<=2;dx++) for(var dz=-2;dz<=2;dz++) {
              world.setChunkForced(cx+dx,cz+dz,true); XH6Test.forced.push([cx+dx,cz+dz]);
            }
          }
        } else if (phase === 'structure_diagnose') {
          var LootChest=Java.loadClass('noobanidus.mods.lootr.common.block.entity.LootrChestBlockEntity');
          var Pos=Java.loadClass('net.minecraft.core.BlockPos'),Dir=Java.loadClass('net.minecraft.core.Direction');
          var Height=Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
          var cx=Math.floor(Number(XH6Test.structure.x)/16),cz=Math.floor(Number(XH6Test.structure.z)/16), chest=null;
          for(var dx=-2;dx<=2;dx++)for(var dz=-2;dz<=2;dz++)world.getChunk(cx+dx,cz+dz).getBlockEntities().values().forEach(be=>{
            var at=be.getBlockPos();if(!chest&&be instanceof LootChest&&XHHunting.area(world,at)&&XHHunting.area(world,at).id==='hunting_1')chest=be;
          });
          checks['原生地表遗迹容器已定位']=!!chest;
          if(!chest)throw Error('未找到自然结构容器');
          var pos=chest.getBlockPos(), map=[];
          for(var z=-10;z<=10;z++)for(var x=-10;x<=10;x++){
            var px=Number(pos.x)+x,pz=Number(pos.z)+z,at=new Pos(px,Number(pos.y),pz);
            var below=at.below(), state=world.getBlockState(at),above=world.getBlockState(at.above());
            map.push({x:x,z:z,top:Number(world.getHeight(Height.WORLD_SURFACE,px,pz)),
              feet:String(world.getBlock(px,Number(pos.y),pz).id),head:String(world.getBlock(px,Number(pos.y)+1,pz).id),
              floor:String(world.getBlock(px,Number(pos.y)-1,pz).id),air:state.isAir()&&above.isAir(),solid:world.getBlockState(below).isFaceSturdy(world,below,Dir.UP)});
          }
          notes['真实箱坐标']=[Number(pos.x),Number(pos.y),Number(pos.z)];
          JsonIO.write('kubejs/exported/xh6_surface_map.json',{chest:notes['真实箱坐标'],cells:map});
          notes['诊断范围']='仅保存21×21地形与原生高度，不放置结构或改动地形；不开箱、不作为通路验收。';
        } else if (phase === 'structure_walk') {
          var LootChest=Java.loadClass('noobanidus.mods.lootr.common.block.entity.LootrChestBlockEntity');
          var Pos=Java.loadClass('net.minecraft.core.BlockPos'), Dir=Java.loadClass('net.minecraft.core.Direction');
          var cx=Math.floor(Number(XH6Test.structure.x)/16),cz=Math.floor(Number(XH6Test.structure.z)/16), chest=null;
          for(var dx=-2;dx<=2;dx++) for(var dz=-2;dz<=2;dz++)world.getChunk(cx+dx,cz+dz).getBlockEntities().values().forEach(be=>{
            var at=be.getBlockPos();if(!chest&&be instanceof LootChest&&XHHunting.area(world,at)&&XHHunting.area(world,at).id==='hunting_1')chest=be;
          });
          checks['正式自然遗迹含Lootr箱']=!!chest;
          if(!chest)throw Error('自然遗迹未生成Lootr箱');
          var pos=chest.getBlockPos();
          checks['遗迹宝箱位于地表高度']=Number(pos.y)>=64;
          var Vec=Java.loadClass('net.minecraft.world.phys.Vec3'),Clip=Java.loadClass('net.minecraft.world.level.ClipContext');
          var ClipBlock=Java.loadClass('net.minecraft.world.level.ClipContext$Block'),ClipFluid=Java.loadClass('net.minecraft.world.level.ClipContext$Fluid');
          var free=function(x,y,z){var q=new Pos(x,y,z);if(!world.hasChunkAt(q))return false;var state=world.getBlockState(q);
            return state.getCollisionShape(world,q).isEmpty()&&state.getFluidState().isEmpty();};
          var stand=function(x,y,z){var below=new Pos(x,y-1,z);return free(x,y,z)&&free(x,y+1,z)&&world.hasChunkAt(below)
            &&String(world.getBlock(x,y-1,z).id)!=='minecraft:magma_block'
            &&world.getBlockState(below).isCollisionShapeFullBlock(world,below);};
          var start=null,dirs=[[1,0],[-1,0],[0,1],[0,-1]];
          dirs.forEach(dir=>{var x=Number(pos.x)+dir[0]*8,z=Number(pos.z)+dir[1]*8;if(!start&&stand(x,64,z))start={x:x,y:64,z:z,parent:-1};});
          if(!start)throw Error('遗迹外8格无安全天然起点');
          var nodes=[start],head=0,seen={},goal=null;seen[start.x+','+start.y+','+start.z]=true;
          while(head<nodes.length&&head<5000&&!goal){
            var at=nodes[head],index=head++, ddx=Number(pos.x)-at.x,ddz=Number(pos.z)-at.z;
            if(Math.abs(ddx)<=2&&Math.abs(ddz)<=2&&Math.abs(Number(pos.y)-at.y)<=2){
              var ray=world.clip(new Clip(new Vec(at.x+0.5,at.y+1.62,at.z+0.5),new Vec(Number(pos.x)+0.5,Number(pos.y)+0.5,Number(pos.z)+0.5),ClipBlock.OUTLINE,ClipFluid.NONE,p));
              var hit=ray.getBlockPos();if(Number(hit.x)===Number(pos.x)&&Number(hit.y)===Number(pos.y)&&Number(hit.z)===Number(pos.z))goal=index;
            }
            if(goal!==null)break;
            for(var d=0;d<dirs.length;d++)for(var k=0;k<3;k++){
              var step=k===0?0:k===1?1:-1,nx=at.x+dirs[d][0],ny=at.y+step,nz=at.z+dirs[d][1],key=nx+','+ny+','+nz;
              if(Math.abs(nx-start.x)>20||Math.abs(nz-start.z)>20||Math.abs(ny-64)>6||seen[key])continue;
              if(step===1&&(!free(at.x,at.y+2,at.z)||!free(at.x,at.y+3,at.z)))continue;
              if(step===-1&&(!free(nx,at.y,nz)||!free(nx,at.y+1,nz)))continue;
              if(stand(nx,ny,nz)){seen[key]=true;nodes.push({x:nx,y:ny,z:nz,parent:index});}
            }
          }
          checks['遗迹有可见且安全的天然行走路线']=goal!==null;
          if(goal===null)throw Error('保守BFS未找到可见安全路线');
          var route=[],j=goal;while(j>0){route.push(nodes[j]);j=nodes[j].parent;}route.reverse();
          if(route.length>35)throw Error('安全路线超过夹具移动时限');
          XH6Test.structureChest=chest;
          var sx=start.x+0.5,sy=start.y,sz=start.z+0.5;
          var previousAcks=Object.keys(XH6Test.heartbeat.positions).length;
          XH6Test.preparedTeleport={before:[Number(p.getX()),Number(p.getY()),Number(p.getZ())],expected:[sx,sy,sz],tick:Number(server.tickCount),acksBefore:previousAcks};
          p.connection.teleport(sx,sy,sz,0,0);
          var Move=Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
          XH6Test.structureMove={frame:0,active:true,done:false,error:null,start:[sx,sy,sz],end:null,path:route};
          var seg=0,frame=0,from=null,falling=false,fallVel=0,fallY=0;
          XH6Test.walkToChest=function(){var m=XH6Test.structureMove;if(!m.active)return;
            try {
              if(seg>=route.length){m.active=false;m.done=true;return;}
              var dest=route[seg];if(!from){from={x:Number(p.getX()),y:Number(p.getY()),z:Number(p.getZ())};falling=false;fallVel=0;fallY=from.y;}
              frame++;m.frame++;var delta=dest.y-from.y,duration=Math.abs(delta)>0.1?15:5,frac=Math.min(frame/(duration===5?5:10),1),nextY=from.y;
              if(delta>0.1){var v=0.42,rise=0;for(var t=0;t<frame;t++){rise+=v;v=(v-0.08)*0.98;}nextY=from.y+rise;if(frame>=8&&nextY<dest.y)nextY=dest.y;}
              else if(delta < -0.1){var hx=from.x+(dest.x+0.5-from.x)*frac,hz=from.z+(dest.z+0.5-from.z)*frac;
                if(world.noCollision(p,p.getBoundingBox().move(hx-Number(p.getX()),-0.05,hz-Number(p.getZ()))))falling=true;
                if(falling){fallVel=(fallVel+0.08)*0.98;fallY=Math.max(dest.y,fallY-fallVel);}nextY=fallY;}
              if(delta>0.1&&frame===duration)nextY=dest.y;
              var rx=from.x+(dest.x+0.5-from.x)*frac,rz=from.z+(dest.z+0.5-from.z)*frac;
              p.connection.handleMovePlayer(new Move(rx,nextY,rz,duration===5||(frame>=9&&Math.abs(nextY-dest.y)<0.01)));
              m.end=[Number(p.getX()),Number(p.getY()),Number(p.getZ())];
              if(frame===duration){if(Math.abs(Number(p.getX())-(dest.x+0.5))>0.12||Math.abs(Number(p.getZ())-(dest.z+0.5))>0.12||Math.abs(Number(p.getY())-dest.y)>0.12)throw Error('地表路线碰撞未到达第'+seg+'格');seg++;frame=0;from=null;}
              server.scheduleInTicks(1,XH6Test.walkToChest);
            }catch(err){m.error=String(err);m.active=false;}
          };
          server.scheduleInTicks(3,()=>{
            try {
              XH6Test.scan();
              XH6Test.preparedTeleport.afterAck=[Number(p.getX()),Number(p.getY()),Number(p.getZ())];
              XH6Test.preparedTeleport.acksAfter=Object.keys(XH6Test.heartbeat.positions).length;
              XH6Test.preparedTeleport.tickAfter=Number(server.tickCount);
              if(Object.keys(XH6Test.heartbeat.positions).length<=previousAcks)throw Error('地表准备传送尚无新的客户端确认');
              server.scheduleInTicks(2,XH6Test.walkToChest);
            }catch(err){XH6Test.structureMove.error=String(err);XH6Test.structureMove.active=false;}
          });
          notes['地表接近夹具']='直接传送到离箱8格的天然地表作能力准备，再由玩家逐tick移动包步行至箱旁；不证明从入口完整自然跋涉。';
        } else if (phase === 'structure_open') {
          var Pos=Java.loadClass('net.minecraft.core.BlockPos'), LootChest=Java.loadClass('noobanidus.mods.lootr.common.block.entity.LootrChestBlockEntity');
          var Hand=Java.loadClass('net.minecraft.world.InteractionHand'), Hit=Java.loadClass('net.minecraft.world.phys.BlockHitResult');
          var Vec=Java.loadClass('net.minecraft.world.phys.Vec3'), Dir=Java.loadClass('net.minecraft.core.Direction');
          var Click=Java.loadClass('net.minecraft.world.inventory.ClickType'), chest=null, observed=[];
          var cx=Math.floor(Number(XH6Test.structure.x)/16),cz=Math.floor(Number(XH6Test.structure.z)/16);
          for(var dx=-2;dx<=2;dx++) for(var dz=-2;dz<=2;dz++) {
            world.getChunk(cx+dx,cz+dz).getBlockEntities().values().forEach(be => {
              var at=be.getBlockPos();
              if(be instanceof LootChest) {
                observed.push([at.x,at.y,at.z]);
                if(!chest && !!XHHunting.area(world,at) && XHHunting.area(world,at).id==='hunting_1'
                  && !world.getBlockState(at.above()).isRedstoneConductor(world,at.above())) chest=be;
              }
            });
          }
          checks['自然结构生成Lootr箱']=!!chest;
          notes['实际Lootr容器坐标']=observed;
          if(!chest) throw Error('自然结构附近未找到可开启的一区Lootr箱');
          var pos=chest.getBlockPos();
          var walked=XH6Test.structureMove;
          checks['本人实际步行到遗迹箱旁']=!!walked&&walked.done&&!walked.active&&!walked.error
            &&Math.abs(Number(p.getX())-(Number(pos.x)+0.5))<=2.5&&Math.abs(Number(p.getZ())-(Number(pos.z)+0.5))<=2.5;
          notes['箱旁实际移动']=walked;notes['原生准备传送与确认']=XH6Test.preparedTeleport;
          var RK=Java.loadClass('net.minecraft.resources.ResourceKey'), Reg=Java.loadClass('net.minecraft.core.registries.Registries');
          var RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
          var original=chest.getInfoLootTable();
          checks['原生结构原表未被提前领取']=!!original&&String(original.location())==='minecraft:chests/ruined_portal'&&!chest.hasBeenOpened();
          XH6Test.other=LDTest.online(server,{stayInWorld:true,tickConnection:true});
          var other=LDTest.relogin(server,XH6Test.other); XH6Test.other=other;
          other.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
          other['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](world,Number(pos.x)+0.5,Number(pos.y),Number(pos.z)+1.5,0,0);
          if(other.isChangingDimension())other.hasChangedDimension();
          checks['两名都是普通生存在线玩家']=!p.isCreative()&&!p.isSpectator()&&!other.isCreative()&&!other.isSpectator()
            &&String(other.gameMode.getGameModeForPlayer())==='SURVIVAL';
          notes['两人真实类型']=[p,other].map(who=>({nativeServerPlayer:who instanceof Java.loadClass('net.minecraft.server.level.ServerPlayer'),creative:who.isCreative(),spectator:who.isSpectator(),online:server.getPlayerList().getPlayers().contains(who)}));
          checks['两个独立在线玩家']=String(p.uuid)!==String(other.uuid)&&server.getPlayerList().getPlayers().contains(p)
            &&server.getPlayerList().getPlayers().contains(other);
          var right=function(who) {
            who.setItemInHand(Hand.MAIN_HAND,Item.empty);
            return String(who.gameMode.useItemOn(who,world,who.getMainHandItem(),Hand.MAIN_HAND,
              new Hit(new Vec(Number(pos.x)+0.5,Number(pos.y)+1,Number(pos.z)+0.5),Dir.UP,pos,false)));
          };
          var contents=function(who) {
            var rows=[]; for(var i=0;i<27;i++){var st=Menus.slotItem(who,i);if(!st.isEmpty())rows.push({slot:i,id:String(st.id),count:Number(st.getCount())});}return rows;
          };
          var take=function(who) { for(var i=0;i<27;i++)Menus.click(who,i,0,Click.QUICK_MOVE); };
          var firstAction=right(p), a=contents(p);
          checks['首次真实右键由生产事件绑定一区专表']=!!chest.getInfoLootTable()&&String(chest.getInfoLootTable().location())==='liandong:hunting/supply_1';
          take(p); var aLeft=contents(p); p.doCloseContainer();
          var bAction=right(other), b=contents(other); take(other); var bLeft=contents(other); other.doCloseContainer();
          var aReopen=right(p), aAgain=contents(p); p.doCloseContainer();
          var bReopen=right(other), bAgain=contents(other); other.doCloseContainer();
          checks['两名本人分别右键获得独立奖励']=firstAction==='SUCCESS'&&bAction==='SUCCESS'&&a.length>0&&b.length>0;
          checks['各自取空与再次开启不重复']=aLeft.length===0&&bLeft.length===0&&aReopen==='SUCCESS'&&bReopen==='SUCCESS'&&aAgain.length===0&&bAgain.length===0;
          var allowed=['minecraft:bread','minecraft:string','minecraft:iron_nugget','lightmanscurrency:coin_copper'];
          checks['一区专表实际两人奖励只含候选物']=a.concat(b).every(row=>allowed.indexOf(row.id)>=0);
          notes['两人实际容器内容']={one:a,two:b,oneLeft:aLeft,twoLeft:bLeft,oneAgain:aAgain,twoAgain:bAgain};
          notes['结构夹具边界']='原生定位并加载世界自然结构，由生产右键事件绑定一区专表；玩家直接传送准备，均为在线服务器模拟连接。';
        } else if (phase === 'loot_sample') {
          var RK=Java.loadClass('net.minecraft.resources.ResourceKey'), Reg=Java.loadClass('net.minecraft.core.registries.Registries');
          var RL=Java.loadClass('net.minecraft.resources.ResourceLocation'), Vec=Java.loadClass('net.minecraft.world.phys.Vec3');
          var Builder=Java.loadClass('net.minecraft.world.level.storage.loot.LootParams$Builder');
          var Params=Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParams');
          var Sets=Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParamSets');
          var samples=[
            {id:'liandong:hunting/supply_1',x:-220,allowed:['minecraft:bread','minecraft:string','minecraft:iron_nugget','lightmanscurrency:coin_copper']},
            {id:'liandong:hunting/supply_2',x:220,allowed:['minecraft:bread','minecraft:arrow','minecraft:iron_ingot','lightmanscurrency:coin_copper']}
          ];
          var LootCategory=Java.loadClass('dev.shadowsoffire.apotheosis.loot.LootCategory');
          var allItems=['minecraft:bread','minecraft:string','minecraft:iron_nugget','lightmanscurrency:coin_copper','minecraft:arrow','minecraft:iron_ingot'];
          checks['专表候选物均非神化装备转换类别']=allItems.every(id=>LootCategory.forItem(Item.of(id)).isNone());
          checks['专表候选物不在绳索替换标签']=allItems.every(id=>!Ingredient.of('#supplementaries:ropes').test(Item.of(id)));
          var Relic=Java.loadClass('it.hurts.sskirillss.relics.items.relics.base.IRelicItem');
          var ItemRegistry=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ITEM;
          var Pattern=Java.loadClass('java.util.regex.Pattern'),relicMatches=[],relicCount=0,relicEntries=0;
          var matches=function(list,value) {var found=false;list.forEach(s=>{
            try {if(Pattern.compile(String(s)).matcher(value).matches())found=true;}catch(err){if(String(s)===value)found=true;}
          });return found;};
          ItemRegistry.forEach(item=>{
            if(!(item instanceof Relic))return;relicCount++;
            var data=item.getLootData();if(!data)return;
            data.getEntries().forEach(entry=>{relicEntries++;
              if(matches(entry.getDimensions(),'liandong:hunting')&&matches(entry.getBiomes(),'liandong:hunting')
                &&(matches(entry.getTables(),'liandong:hunting/supply_1')||matches(entry.getTables(),'liandong:hunting/supply_2')))
                relicMatches.push(String(ItemRegistry.getKey(item)));
            });
          });
          checks['运行态遗物配置无专表匹配']=relicCount>0&&relicEntries>0&&relicMatches.length===0;
          notes['遗物原生匹配配置']={items:relicCount,entries:relicEntries,matches:relicMatches};
          var parser=Java.loadClass('com.google.gson.JsonParser'), manager=server.getResourceManager();
          var resources=manager.getResourceStack(RL.parse('neoforge:loot_modifiers/global_loot_modifiers.json'));
          var listed=[],packs=[];
          resources.forEach(res=>{
            var reader=res.openAsReader(),data;
            try {data=JSON.parse(String(parser.parseReader(reader)));} finally {reader.close();}
            if(data.replace)listed=[];
            (data.entries||[]).forEach(id=>{if(listed.indexOf(String(id))<0)listed.push(String(id));});
            packs.push({source:String(res.sourcePackId()),replace:!!data.replace,entries:(data.entries||[]).length});
          });
          var resolved=[],unresolved=[];
          listed.forEach(id=>{
            var parts=id.split(':'), resource=manager.getResource(RL.parse(parts[0]+':loot_modifiers/'+parts[1]+'.json'));
            if(!resource.isPresent()){unresolved.push(id);return;}
            var reader=resource.get().openAsReader(),data;
            try {data=JSON.parse(String(parser.parseReader(reader)));} finally {reader.close();}
            resolved.push({id:id,source:String(resource.get().sourcePackId()),definition:data});
          });
          JsonIO.write('kubejs/exported/xh6_glm_audit.json',{packs:packs,listed:listed,resolved:resolved,unresolved:unresolved});
          checks['运行时全局掉落声明均可解析']=listed.length>0&&unresolved.length===0;
          notes['全局掉落声明资源']={packs:packs,count:listed.length,unresolved:unresolved};
          samples.forEach(row => {
            var table=server.reloadableRegistries().getLootTable(RK.create(Reg.LOOT_TABLE,RL.parse(row.id)));
            var seen={},unexpected={},wrongCount=0;
            for(var i=0;i<100;i++) {
              var lp=new Builder(world).withParameter(Params.ORIGIN,new Vec(row.x+0.5,64,100.5))
                .withParameter(Params.THIS_ENTITY,p).withLuck(p.getLuck()).create(Sets.CHEST);
              var stacks=table.getRandomItems(lp); if(stacks.size()!==3)wrongCount++;
              stacks.forEach(st=>{var id=String(st.id);seen[id]=(seen[id]||0)+Number(st.getCount());if(row.allowed.indexOf(id)<0)unexpected[id]=(unexpected[id]||0)+1;});
            }
            checks[row.id+'百次原生抽样无额外物']=wrongCount===0&&Object.keys(unexpected).length===0;
            notes[row.id]={rolls:100,wrongCount:wrongCount,seen:seen,unexpected:unexpected};
          });
          notes['专表边界']='直接原生抽样含ORIGIN、THIS_ENTITY及luck，测试全局修改器实际结果；100次不是概率上限证明。';
        } else if (phase === 'tier_two') {
          var q=XH6Test.other, NBT=Java.loadClass('net.minecraft.nbt.CompoundTag');
          var Click=Java.loadClass('net.minecraft.world.inventory.ClickType'), Hand=Java.loadClass('net.minecraft.world.InteractionHand');
          var Spawn=Java.loadClass('net.minecraft.world.entity.MobSpawnType'), Type=Java.loadClass('net.minecraft.world.entity.EntityType');
          var Pos=Java.loadClass('net.minecraft.core.BlockPos');
          q.persistentData.putLong('ld_growth_retained_xp',LDLevel.requiredXp(10));
          q.persistentData.putInt('ld_growth_version',LDLevel.cfg.growth.version);
          var civ=new NBT(); civ.putInt('version',LDLevel.cfg.civilization.version); civ.putInt('stage',1); civ.putInt('verified_max',1);
          q.persistentData.put('ld_civilization',civ);
          q.getInventory().clearContent(); q.getInventory().setItem(0,Item.of('lightmanscurrency:coin_gold',2));
          var quote=LDServices.preview(q,'hunting_2'), before=Number(LDShop.balance(LDShop.snapshot(q)));
          checks['预设二阶可报价二区']=LDLevel.stage(q)===1&&quote.available;
          LDGui.open(q,'services'); Menus.click(q,15,0,Click.PICKUP); Menus.click(q,29,0,Click.PICKUP);
          if(q.isChangingDimension())q.hasChangedDimension();
          var receipt=LDServices.receipt(q), after=Number(LDShop.balance(LDShop.snapshot(q)));
          checks['二阶真实菜单付费抵达二区']=!!receipt&&receipt.state==='delivered'&&receipt.key==='hunting_2'
            &&before-after===quote.cost&&!!XHHunting.position(q)&&XHHunting.position(q).id==='hunting_2';
          q.setPos(200.5,64,100.5); q.setItemInHand(Hand.MAIN_HAND,Item.of('minecraft:iron_sword'));
          var m=Type.SKELETON.spawn(world,new Pos(201,64,100),Spawn.NATURAL);
          if(m) { XH6Test.mobs.push(m);m.setNoAi(true);m.setHealth(0.001);q.resetAttackStrengthTicker();q.attack(m); }
          var source=m?Java.loadClass('cn.xinhuo.region.RegionRules').source(m):null;
          checks['二区本人真实攻击击杀本区骷髅']=!!m&&Number(m.getHealth())<=0&&!!source
            &&String(source.getString('region'))==='hunting_2'&&String(source.getString('tier'))==='HAVEN';
          notes['二区能力夹具']='为资格预置新版阶段与经验、为支付预置硬币，骷髅显式NATURAL且调低血量，不代表自然晋升和自然刷怪。';
          notes['二区支付']={before:before,after:after,quote:quote.cost,receipt:receipt};
        } else if (phase === 'cross_damage') {
          var Type=Java.loadClass('net.minecraft.world.entity.EntityType'),Spawn=Java.loadClass('net.minecraft.world.entity.MobSpawnType');
          var Pos=Java.loadClass('net.minecraft.core.BlockPos'),Hand=Java.loadClass('net.minecraft.world.InteractionHand');
          var Equipment=Java.loadClass('net.minecraft.world.entity.EquipmentSlot'),q=XH6Test.other;
          var m=Type.ZOMBIE.spawn(world,new Pos(-220,64,100),Spawn.NATURAL);
          if(!m)throw Error('跨区反证僵尸未生成');
          XH6Test.mobs.push(m);XH6Test.crossUuid=String(m.uuid);m.setNoAi(true);m.setPersistenceRequired();
          m.setItemSlot(Equipment.MAINHAND,Item.of('minecraft:stick'));m.setGuaranteedDrop(Equipment.MAINHAND);
          var src=Java.loadClass('cn.xinhuo.region.RegionRules').source(m), hp=Number(m.getHealth());
          m.setPos(201.5,64,104.5);q.setPos(200.5,64,104.5);q.resetAttackStrengthTicker();q.attack(m);
          checks['跨界怪物不能被二区玩家伤害']=!!src&&String(src.getString('region'))==='hunting_1'&&Number(m.getHealth())===hp;
          m.setPos(-220.5,64,100.5);p.setPos(-219.5,64,100.5);p.setItemInHand(Hand.MAIN_HAND,Item.of('minecraft:iron_sword'));
          m.setHealth(0.001);p.resetAttackStrengthTicker();p.attack(m);
          checks['回出生区后本人真实攻击可击杀']=Number(m.getHealth())<=0;
          p.setPos(-235.5,64,100.5);
          notes['跨区怪物夹具']='僵尸显式NATURAL，在两区间坐标移动；木棍保证装备掉落以测试实际拾取事件。';
        } else if (phase === 'cross_pickup') {
          var Box=Java.loadClass('net.minecraft.world.phys.AABB'),Items=Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
          var q=XH6Test.other, drop=null;
          notes['死亡事件掉落记录']=XH6Test.crossDrops||null;
          world.getEntitiesOfClass(Items,new Box(-224,62,96,-216,68,104)).forEach(item=>{
            if(String(item.getItem().id)==='minecraft:stick'&&String(item.persistentData.getString('xh6_hunting_drop_v1'))==='hunting_1')drop=item;
          });
          checks['真实死亡装备掉落带出生区来源']=!!drop;
          if(!drop)throw Error('未找到带来源的木棍掉落');
          XH6Test.mobs.push(drop);drop.setNoGravity(true);drop.setNoPickUpDelay();
          q.setPos(200.5,64,104.5);drop.setPos(200.5,64,104.5);
          var before=Number(drop.getItem().getCount());drop.playerTouch(q);
          checks['跨区掉落无法被二区拾取']=!drop.isRemoved()&&Number(drop.getItem().getCount())===before;
          p.setPos(-219.5,64,100.5);drop.setPos(-219.5,64,100.5);drop.playerTouch(p);
          checks['来源区本人实际拾取']=drop.isRemoved()||drop.getItem().isEmpty();
        } else if (phase === 'return_home') {
          XH6Test.returnCode=server.getCommands().performPrefixedCommand(p.createCommandSourceStack(),'home home');
          if(p.isChangingDimension())p.hasChangedDimension(); XH6Test.scan();
          notes['实际命令返回']={sethome:XH6Test.homeSet,home:XH6Test.returnCode};
        } else if (phase === 'finish') {
          var progress=XHTrial.progress(p); notes['试炼本人进度']=progress;
          checks['本人探索与三次伤害凭证合流']=progress.exploration&&progress.kills===3&&progress.completed;
          checks['连接仍可用']=XH6Test.conn.isConnected()&&!XH6Test.heartbeat.error;
          checks['本人从猎场安全回家']=String(p.serverLevel().dimension)===XH6Test.home.dim
            &&Math.abs(Number(p.getX())-XH6Test.home.x)<3&&Math.abs(Number(p.getY())-XH6Test.home.y)<3
            &&Math.abs(Number(p.getZ())-XH6Test.home.z)<3;
          notes['边界']='能力测试准备硬币、阶段、经验、显式生成原因和怪物血量；结构处直接传送准备，Lootr为两名在线模拟玩家；自然刷怪、奖励平衡和真人体验另核。';
        }
      }catch(err){error=String(err);notes['异常栈']=String(err.stack);}
      finally {
        if(phase==='finish'||phase==='structure_diagnose'||error||Object.keys(checks).some(k=>checks[k]!==true)) {
          try { if(XH6Test.heartbeat)XH6Test.heartbeat.active=false; if(XH6Test.move)XH6Test.move.active=false; if(XH6Test.structureMove)XH6Test.structureMove.active=false; }catch(ignore){}
          try { if(XH6Test.oldEnabled){LDServices.cfg.services.hunting_1.enabled=XH6Test.oldEnabled.one;LDServices.cfg.services.hunting_2.enabled=XH6Test.oldEnabled.two;} }catch(err){XH6Test.errors.push('恢复服务配置:'+err);}
          XH6Test.mobs.forEach(m=>{try{m.discard();}catch(err){XH6Test.errors.push('移除怪物:'+err);}});
          try { if(XH6Test.world)XH6Test.forced.forEach(q=>XH6Test.world.setChunkForced(q[0],q[1],false)); }catch(err){XH6Test.errors.push('区块强载:'+err);}
          try { var cleanup=LDTest.cleanup(server); if(cleanup.length)XH6Test.errors.push('连接:'+cleanup.join(',')); }catch(err){XH6Test.errors.push('连接:'+err);}
          if(XH6Test.errors.length){checks['清理无异常']=false;notes['清理异常']=XH6Test.errors;}
        }
      }
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
    })
)));
