package cn.xinhuo.region.mixin;
import cn.xinhuo.region.InscriptionStudyEvent;
import io.redspace.ironsspellbooks.api.spells.ISpellContainer;
import io.redspace.ironsspellbooks.api.spells.SpellData;
import io.redspace.ironsspellbooks.item.Scroll;
import io.redspace.ironsspellbooks.item.SpellBook;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.core.BlockPos;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.common.util.FakePlayer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
@Mixin(targets="io.redspace.ironsspellbooks.gui.inscription_table.InscriptionTableMenu",remap=false)
public abstract class InscriptionStudyMixin {
 @Shadow private Player player;
 @Shadow public abstract Slot getSpellBookSlot();
 @Shadow public abstract Slot getScrollSlot();
 @Unique private boolean xh$button;
 @Unique private String xh$spell;
 @Unique private int xh$count, xh$index, xh$level;
 @Unique private ItemStack xh$book, xh$scroll;
 @Inject(method="clickMenuButton",at=@At("HEAD")) private void xh$start(Player p,int id,CallbackInfoReturnable<Boolean> ci) { xh$button = id < 0 && p == player; }
 @Inject(method="clickMenuButton",at=@At("RETURN")) private void xh$end(Player p,int id,CallbackInfoReturnable<Boolean> ci) { xh$button=false; }
 @Inject(method="doInscription",at=@At("HEAD")) private void xh$before(int index,CallbackInfo ci) {
  xh$spell=null; xh$book=null; xh$scroll=null;
  try {
   if (!xh$button || !(player instanceof ServerPlayer p) || p instanceof FakePlayer || p.isCreative() || p.isSpectator() || p.containerMenu != (Object)this || !p.containerMenu.stillValid(p)) return;
   ItemStack b=getSpellBookSlot().getItem(), s=getScrollSlot().getItem();
   if (!(b.getItem() instanceof SpellBook) || !(s.getItem() instanceof Scroll) || s.isEmpty()) return;
   ISpellContainer c=ISpellContainer.get(b); if(index<0 || index>=c.getMaxSpellCount()) return;
   SpellData data=ISpellContainer.get(s).getSpellAtIndex(0), old=c.getSpellAtIndex(index);
   String id=data.getSpell().getSpellId(); if(!id.equals("irons_spellbooks:firebolt")&&!id.equals("irons_spellbooks:heal"))return;
   if(data.equals(old))return;
   xh$spell=id; xh$index=index; xh$level=data.getLevel(); xh$count=s.getCount(); xh$book=b; xh$scroll=s;
  } catch (RuntimeException ignored) { xh$spell=null; }
 }
 @Inject(method="doInscription",at=@At(value="INVOKE",target="Lio/redspace/ironsspellbooks/api/spells/ISpellContainer;set(Lnet/minecraft/world/item/ItemStack;Lio/redspace/ironsspellbooks/api/spells/ISpellContainer;)V",shift=At.Shift.AFTER),require=1,allow=1)
 private void xh$done(int index,CallbackInfo ci) {
  try {
   if(xh$spell==null || !(player instanceof ServerPlayer p) || p.containerMenu!=(Object)this || getSpellBookSlot().getItem()!=xh$book) return;
   ItemStack now=getScrollSlot().getItem(); int count=now.isEmpty()?0:now.getCount();
   if(count!=xh$count-1 || (!now.isEmpty() && now!=xh$scroll)) return;
   SpellData data=ISpellContainer.get(xh$book).getSpellAtIndex(xh$index);
   if(index!=xh$index || !xh$spell.equals(data.getSpell().getSpellId()) || xh$level!=data.getLevel())return;
   NeoForge.EVENT_BUS.post(new InscriptionStudyEvent(p,(AbstractContainerMenu)(Object)this,xh$spell,false));
  } catch(RuntimeException ex) { System.err.println("[铭刻研究] 完成未记录: "+ex); } finally { xh$spell=null; xh$book=null; xh$scroll=null; }
 }
 @Inject(method="lambda$removed$1",at=@At("RETURN"),require=1,allow=1)
 private void xh$returned(Player p,Level l,BlockPos pos,CallbackInfo ci) {
  if(p!=player || !(p instanceof ServerPlayer sp) || p instanceof FakePlayer)return;
  try { NeoForge.EVENT_BUS.post(new InscriptionStudyEvent(sp,(AbstractContainerMenu)(Object)this,"",true)); }
  catch(RuntimeException ex) { System.err.println("[铭刻研究] 归还未记录: "+ex); }
 }
}
