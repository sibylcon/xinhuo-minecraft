package cn.xinhuo.region;

import net.minecraft.core.registries.Registries;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.registries.DeferredBlock;
import net.neoforged.neoforge.registries.DeferredHolder;
import net.neoforged.neoforge.registries.DeferredRegister;

@Mod("xinhuo_region")
public final class RegionMod {
    private static final DeferredRegister.Blocks BLOCKS = DeferredRegister.createBlocks("xinhuo_region");
    private static final DeferredRegister.Items ITEMS = DeferredRegister.createItems("xinhuo_region");
    private static final DeferredRegister<BlockEntityType<?>> ENTITIES = DeferredRegister.create(Registries.BLOCK_ENTITY_TYPE, "xinhuo_region");
    public static final DeferredBlock<ExpeditionSupplyBlock> SUPPLY = BLOCKS.register("expedition_supply", () -> new ExpeditionSupplyBlock());
    public static final DeferredHolder<net.minecraft.world.item.Item, BlockItem> SUPPLY_ITEM = ITEMS.registerSimpleBlockItem(SUPPLY);
    public static final DeferredHolder<BlockEntityType<?>, BlockEntityType<ExpeditionSupplyBlockEntity>> SUPPLY_ENTITY = ENTITIES.register("expedition_supply", () -> BlockEntityType.Builder.of(ExpeditionSupplyBlockEntity::new, SUPPLY.get()).build(null));

    public static final DeferredBlock<WorkshopAssistantBlock> WORKSHOP_ASSISTANT = BLOCKS.register("workshop_assistant", () -> new WorkshopAssistantBlock());
    public static final DeferredHolder<net.minecraft.world.item.Item, WorkshopAssistantItem> WORKSHOP_ASSISTANT_ITEM = ITEMS.register("workshop_assistant", () -> new WorkshopAssistantItem(WORKSHOP_ASSISTANT.get(), new net.minecraft.world.item.Item.Properties()));
    public static final DeferredHolder<BlockEntityType<?>, BlockEntityType<WorkshopAssistantBlockEntity>> WORKSHOP_ASSISTANT_ENTITY = ENTITIES.register("workshop_assistant", () -> BlockEntityType.Builder.of(WorkshopAssistantBlockEntity::new, WORKSHOP_ASSISTANT.get()).build(null));

    public RegionMod(IEventBus bus) {
        BLOCKS.register(bus); ITEMS.register(bus); ENTITIES.register(bus);
        cn.xinhuo.compat.AircraftSupplyPad.register();
        cn.xinhuo.compat.SourceCannonSupply.register();
        cn.xinhuo.compat.PhysicalProvisioning.register();
        cn.xinhuo.compat.FieldWaterIrrigation.register();
        cn.xinhuo.compat.FieldArcheryCourse.register();
        cn.xinhuo.compat.LivestockCareStation.register();
        cn.xinhuo.compat.HuntingSpawnBridge.register();
        cn.xinhuo.compat.EquipmentAccess.register();
        cn.xinhuo.compat.VillagerTradeGovernance.register();
        RegionRules.load(); FieldSurvey.register(); HarbingerEnvironment.register(); ThermalAncientEnvironment.register(); IgnisMaledictusEnvironment.register();
        WorkshopAssistantBlock.registerSneakWrench();
    }
}
