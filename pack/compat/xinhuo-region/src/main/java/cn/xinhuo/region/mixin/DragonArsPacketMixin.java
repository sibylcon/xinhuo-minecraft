package cn.xinhuo.region.mixin;
import cn.xinhuo.compat.DragonArsAccess;
import com.hollingsworth.arsnouveau.api.spell.AbstractCaster;
import com.hollingsworth.arsnouveau.api.spell.Spell;
import com.hollingsworth.arsnouveau.common.network.PacketCastSpell;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(value=PacketCastSpell.class, remap=false)
public abstract class DragonArsPacketMixin {
    @WrapOperation(method="onServerReceived", at=@At(value="INVOKE", target="Lcom/hollingsworth/arsnouveau/api/spell/AbstractCaster;castSpell(Lnet/minecraft/world/level/Level;Lnet/minecraft/world/entity/LivingEntity;Lnet/minecraft/world/InteractionHand;Lnet/minecraft/network/chat/Component;Lcom/hollingsworth/arsnouveau/api/spell/Spell;)Lnet/minecraft/world/InteractionResultHolder;"), require=1, remap=false)
    private InteractionResultHolder<ItemStack> xinhuo$cast(AbstractCaster<?> tool, Level level, LivingEntity caster, InteractionHand hand, Component message, Spell spell, Operation<InteractionResultHolder<ItemStack>> original, MinecraftServer server, ServerPlayer player) {
        var old = DragonArsAccess.enterCast(player, hand, player.getItemInHand(hand), caster, level);
        try { return original.call(tool, level, caster, hand, message, spell); } finally { DragonArsAccess.exitCast(old); }
    }
}
