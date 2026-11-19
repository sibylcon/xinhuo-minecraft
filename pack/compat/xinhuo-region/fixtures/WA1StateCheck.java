package cn.xinhuo.region;

import java.lang.reflect.Method;
import java.nio.file.Files;
import java.util.UUID;
import net.minecraft.core.BlockPos;
import net.minecraft.core.HolderLookup;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;

/** 仅构造原生 NBT 与临时标记文件；不构造服务器、世界、玩家或玩家桩。 */
public final class WA1StateCheck {
    private static int checks;
    private static void check(boolean value,String reason) {
        if(!value)throw new AssertionError(reason);checks++;
    }
    private static final UUID OWNER=UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static CompoundTag row(int x) {
        CompoundTag t=new CompoundTag();t.putUUID("owner",OWNER);t.putUUID("instance",new UUID(0,x+10));
        t.putString("dimension","minecraft:overworld");t.putInt("x",x);t.putInt("y",64);t.putInt("z",0);t.putBoolean("active",true);return t;
    }
    private static CompoundTag root(int version,CompoundTag... rows) {
        CompoundTag t=new CompoundTag();t.putInt("version",version);ListTag list=new ListTag();
        for(var r:rows)list.add(r);t.put("entries",list);return t;
    }
    private static WorkshopAssistantRegistry load(CompoundTag t)throws Exception {
        Method m=WorkshopAssistantRegistry.class.getDeclaredMethod("load",CompoundTag.class,HolderLookup.Provider.class);
        m.setAccessible(true);return (WorkshopAssistantRegistry)m.invoke(null,t,null);
    }
    private static CompoundTag moving(int x) {
        CompoundTag t=row(x);t.remove("active");t.putString("status","MOVING");t.putString("kind","STONE");t.putInt("level",12);return t;
    }
    public static void main(String[] args)throws Exception {
        var old=root(2,row(0));var data=load(old);
        check(data.ready()&&data.count(OWNER)==1,"v2原登记保留");
        check(data.save(new CompoundTag(),null).equals(old),"v2往返不改数据");
        var m=moving(0);var pending=load(root(3,m));
        check(pending.ready()&&pending.pending(OWNER)!=null&&pending.count(OWNER)==1,"搬迁仍占名额");
        check(pending.pending(OWNER).destination()==null,"未选择目标可辨识");
        m.putString("destination_dimension","minecraft:overworld");m.putInt("destination_x",4);m.putInt("destination_y",64);m.putInt("destination_z",0);
        var dest=load(root(3,m));check(dest.ready()&&dest.pending(OWNER).destination().equals(new BlockPos(4,64,0)),"目标往返");
        var retired=row(4);retired.remove("active");retired.putString("status","RETIRED");
        var done=load(root(3,retired));check(done.ready()&&done.count(OWNER)==0&&done.knownInstance(retired.getUUID("instance")),"墓碑释放名额不复用实例");
        check(!load(root(2,row(0),row(0))).ready(),"重复实例拒绝");
        check(!load(root(3,moving(0),moving(1))).ready(),"同主人双搬迁拒绝");
        var clash=row(4);clash.remove("active");clash.putString("status","ACTIVE");
        check(!load(root(3,m,clash)).ready(),"目标占位冲突拒绝");
        var bad=m.copy();bad.putInt("level",13);check(!load(root(3,bad)).ready(),"越界等级拒绝");
        bad=m.copy();bad.putString("kind","UNKNOWN");check(!load(root(3,bad)).ready(),"未知种类拒绝");
        var unknown=root(4,m);check(!load(unknown).ready()&&load(unknown).save(new CompoundTag(),null).equals(unknown),"未知版本保留原始NBT");
        var malformed=root(2,row(0));malformed.putString("extra","keep");check(!load(malformed).ready(),"未知键拒绝");
        Method block=WorkshopAssistantDisk.class.getDeclaredMethod("blockIs",CompoundTag.class,BlockPos.class,String.class);block.setAccessible(true);
        for(String air:new String[]{"minecraft:air","minecraft:cave_air","minecraft:void_air"}) {
            CompoundTag chunk=new CompoundTag(),section=new CompoundTag(),states=new CompoundTag(),paletteEntry=new CompoundTag();
            section.putByte("Y",(byte)4);paletteEntry.putString("Name",air);ListTag palette=new ListTag();palette.add(paletteEntry);states.put("palette",palette);
            section.put("block_states",states);ListTag sections=new ListTag();sections.add(section);chunk.put("sections",sections);
            check((boolean)block.invoke(null,chunk,new BlockPos(0,64,0),"minecraft:air"),"三类空气可取消 "+air);
            check(!(boolean)block.invoke(null,chunk,new BlockPos(0,64,0),"xinhuo_region:workshop_assistant"),"空气不可冒认设备");
        }
        Method marker=WorkshopAssistantRegistry.class.getDeclaredMethod("installationMarker",java.nio.file.Path.class);marker.setAccessible(true);
        var path=Files.createTempDirectory("wa1-marker-").resolve("installed");
        check((boolean)marker.invoke(null,path),"首次标记创建");check((boolean)marker.invoke(null,path),"标记重复读回");
        Files.writeString(path,"damaged");check(!(boolean)marker.invoke(null,path),"损坏标记拒绝");check(Files.readString(path).equals("damaged"),"损坏标记不覆盖");
        System.out.println("WA1 原生NBT/文件检查通过："+checks+"；无服务器、世界、玩家或玩家桩。");
    }
}
