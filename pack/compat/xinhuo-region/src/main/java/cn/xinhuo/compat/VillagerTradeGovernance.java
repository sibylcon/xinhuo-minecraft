package cn.xinhuo.compat;

import it.unimi.dsi.fastutil.ints.Int2ObjectMap;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import net.minecraft.core.Holder;
import net.minecraft.core.registries.Registries;
import net.minecraft.tags.EnchantmentTags;
import net.minecraft.util.RandomSource;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.npc.VillagerProfession;
import net.minecraft.world.entity.npc.VillagerTrades;
import net.minecraft.world.item.EnchantedBookItem;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.enchantment.Enchantment;
import net.minecraft.world.item.enchantment.EnchantmentHelper;
import net.minecraft.world.item.enchantment.EnchantmentInstance;
import net.minecraft.world.item.enchantment.ItemEnchantments;
import net.minecraft.world.item.trading.ItemCost;
import net.minecraft.world.item.trading.MerchantOffer;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.village.VillagerTradesEvent;

/**
 * W7：全阶图书管理员附魔书治理。
 * 1-2 级（含砸讲台可洗的新手池）禁止宝藏附魔并限制等级上限（1 级最高 Lv1，2 级最高 Lv2）；
 * 3-5 级限制最高 Lv3-Lv4 并调高高阶附魔书的绿宝石售价，杜绝开局洗满神装。
 */
public final class VillagerTradeGovernance {
    private static final String BOOK_TRADE = "net.minecraft.world.entity.npc.VillagerTrades$EnchantBookForEmeralds";

    private VillagerTradeGovernance() {}

    public static void register() {
        NeoForge.EVENT_BUS.addListener(VillagerTradeGovernance::onTrades);
    }

    private static void onTrades(VillagerTradesEvent event) {
        if (event.getType() != VillagerProfession.LIBRARIAN) return;
        for (Int2ObjectMap.Entry<List<VillagerTrades.ItemListing>> entry : event.getTrades().int2ObjectEntrySet()) {
            int villagerLevel = entry.getIntKey();
            List<VillagerTrades.ItemListing> listings = entry.getValue();
            for (int i = 0; i < listings.size(); i++) {
                VillagerTrades.ItemListing listing = listings.get(i);
                if (listing != null && BOOK_TRADE.equals(listing.getClass().getName())) {
                    listings.set(i, new GovernedBookListing(listing, villagerLevel));
                }
            }
        }
    }

    private static int maxBookLevelFor(int villagerLevel) {
        if (villagerLevel <= 1) return 1;
        if (villagerLevel == 2) return 2;
        if (villagerLevel == 3) return 3;
        return 4;
    }

    private static boolean allowTreasureFor(int villagerLevel) {
        return villagerLevel >= 3;
    }

    private static final class GovernedBookListing implements VillagerTrades.ItemListing {
        private final VillagerTrades.ItemListing delegate;
        private final int villagerLevel;

        private GovernedBookListing(VillagerTrades.ItemListing delegate, int villagerLevel) {
            this.delegate = delegate;
            this.villagerLevel = villagerLevel;
        }

        @Override
        public MerchantOffer getOffer(Entity trader, RandomSource random) {
            int maxBookLevel = maxBookLevelFor(villagerLevel);
            boolean allowTreasure = allowTreasureFor(villagerLevel);
            MerchantOffer picked = null;
            for (int attempt = 0; attempt < 16; attempt++) {
                MerchantOffer candidate = delegate.getOffer(trader, random);
                if (candidate == null) continue;
                if (allowTreasure || !containsTreasureOrDoublePrice(candidate.getResult())) {
                    picked = candidate;
                    break;
                }
            }
            if (picked == null) {
                picked = buildSafeFallbackOffer(trader, random, maxBookLevel);
            }
            if (picked == null) return null;
            return governOffer(picked, maxBookLevel, allowTreasure, random);
        }

        private static boolean containsTreasureOrDoublePrice(ItemStack book) {
            ItemEnchantments stored = EnchantmentHelper.getEnchantmentsForCrafting(book);
            for (Holder<Enchantment> holder : stored.keySet()) {
                if (holder.is(EnchantmentTags.TREASURE) || holder.is(EnchantmentTags.DOUBLE_TRADE_PRICE)) {
                    return true;
                }
            }
            return false;
        }

        private static MerchantOffer buildSafeFallbackOffer(Entity trader, RandomSource random, int maxBookLevel) {
            if (trader == null || trader.level() == null) return null;
            var lookup = trader.level().registryAccess().lookup(Registries.ENCHANTMENT);
            if (lookup.isEmpty()) return null;
            List<Holder<Enchantment>> pool = new ArrayList<>();
            lookup.get().listElements().forEach(holder -> {
                if (holder.is(EnchantmentTags.TRADEABLE)
                        && !holder.is(EnchantmentTags.TREASURE)
                        && !holder.is(EnchantmentTags.DOUBLE_TRADE_PRICE)) {
                    pool.add(holder);
                }
            });
            if (pool.isEmpty()) {
                return new MerchantOffer(new ItemCost(Items.EMERALD, 1), Optional.empty(), new ItemStack(Items.BOOK), 12, 1, 0.2f);
            }
            Holder<Enchantment> chosen = pool.get(random.nextInt(pool.size()));
            int lv = Math.min(maxBookLevel, Math.max(1, chosen.value().getMinLevel()));
            ItemStack book = EnchantedBookItem.createForEnchantment(new EnchantmentInstance(chosen, lv));
            int cost = Math.min(64, 5 + lv * 5 + random.nextInt(6));
            return new MerchantOffer(new ItemCost(Items.EMERALD, cost), Optional.of(new ItemCost(Items.BOOK)), book, 12, 5, 0.2f);
        }

        private MerchantOffer governOffer(MerchantOffer original, int maxBookLevel, boolean allowTreasure, RandomSource random) {
            ItemStack result = original.getResult().copy();
            ItemEnchantments stored = EnchantmentHelper.getEnchantmentsForCrafting(result);
            if (stored.isEmpty()) return original;

            ItemEnchantments.Mutable next = new ItemEnchantments.Mutable(ItemEnchantments.EMPTY);
            int highestLevel = 0;
            boolean hasTreasure = false;
            for (var entry : stored.entrySet()) {
                Holder<Enchantment> holder = entry.getKey();
                boolean treasure = holder.is(EnchantmentTags.TREASURE) || holder.is(EnchantmentTags.DOUBLE_TRADE_PRICE);
                if (!allowTreasure && treasure) continue;
                if (treasure) hasTreasure = true;
                int clamped = Math.min(entry.getIntValue(), maxBookLevel);
                if (clamped >= 1) {
                    next.set(holder, clamped);
                    highestLevel = Math.max(highestLevel, clamped);
                }
            }
            if (highestLevel == 0) {
                return new MerchantOffer(new ItemCost(Items.EMERALD, 1), Optional.empty(), new ItemStack(Items.BOOK),
                    original.getMaxUses(), original.getXp(), original.getPriceMultiplier());
            }
            EnchantmentHelper.setEnchantments(result, next.toImmutable());

            int cost = original.getBaseCostA().getCount();
            if (villagerLevel >= 3 && (highestLevel >= 3 || hasTreasure)) {
                cost = Math.min(64, Math.max(cost * 2, 20 + highestLevel * 8 + (hasTreasure ? 8 : 0)));
            } else if (villagerLevel == 2 && highestLevel >= 2) {
                cost = Math.min(64, Math.max(cost, 12 + random.nextInt(7)));
            }
            return new MerchantOffer(
                new ItemCost(original.getBaseCostA().getItem(), cost),
                original.getItemCostB(),
                result,
                original.getMaxUses(),
                original.getXp(),
                original.getPriceMultiplier()
            );
        }
    }
}
