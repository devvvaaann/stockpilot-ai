import {
  Ingredient,
  MenuRecipe,
  ProvinceConfig,
  ProvinceId,
  Supplier,
} from '../types/stockpilot.js';
import { PROVINCE_CONFIGS } from '../data/provinces.js';

export function formatRupiah(value: number): string {
  return 'Rp' + Math.round(value).toLocaleString('id-ID');
}

export function formatDecimalID(value: number, decimals = 1): string {
  return value.toLocaleString('id-ID', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Deterministic procurement quantity formula:
 * Math.max(0, (prediksiPorsiBesok * takaranResep) + adjustedSafetyStock - sisaStokGudang)
 * If priceChangePct > 25%, reduce safety stock buffer by 50% to protect working capital.
 */
export function calculateProcurementQty(
  predictedPortions: number,
  recipeUsagePerPortion: number,
  baseSafetyStock: number,
  currentStock: number,
  priceChangePct: number
): {
  qtyToBuy: number;
  adjustedSafetyStock: number;
  safetyReduced: boolean;
} {
  const safetyReduced = priceChangePct > 25;
  const adjustedSafetyStock = safetyReduced
    ? Number((baseSafetyStock * 0.5).toFixed(2))
    : baseSafetyStock;

  const rawNeeded =
    predictedPortions * recipeUsagePerPortion + adjustedSafetyStock - currentStock;
  const qtyToBuy = Math.max(0, Math.ceil(rawNeeded * 10) / 10);

  return {
    qtyToBuy,
    adjustedSafetyStock,
    safetyReduced,
  };
}

/** The province with the owner's own selling prices in place of the starting ones. */
export function withMenuPrices(
  province: ProvinceConfig,
  menuPrices: Record<string, number> = {}
): ProvinceConfig {
  return {
    ...province,
    menus: province.menus.map((menu) => ({
      ...menu,
      sellingPrice: menuPrices[menu.id] ?? menu.sellingPrice,
    })),
  };
}

/** Saved ingredients keep the owner's stock and prices, but recipe amounts always come with the app. */
export function withCurrentRecipes(province: ProvinceConfig, saved: Ingredient[]): Ingredient[] {
  return saved.map((ing) => ({
    ...ing,
    recipeUsagePerPortion:
      province.ingredients.find((i) => i.id === ing.id)?.recipeUsagePerPortion ??
      ing.recipeUsagePerPortion,
  }));
}

export interface MenuBEPDetail {
  menu: MenuRecipe;
  hpp: number;
  marginPerPortion: number;
  marginPct: number;
  bepPortionsSolo: number;
}

export interface DynamicBEPResult {
  bepPortions: number;
  bepRevenue: number;
  avgSellingPrice: number;
  avgHpp: number;
  todayMarginPct: number;
  marginDeltaPct: number;
  tomorrowCapitalEstimate: number;
  menuDetails: MenuBEPDetail[];
}

export function calculateMenuHPP(
  menu: MenuRecipe,
  ingredients: Ingredient[]
): number {
  const ingredientMap = new Map(ingredients.map((i) => [i.id, i]));
  const rawMaterialCost = menu.ingredients.reduce((sum, item) => {
    const ing = ingredientMap.get(item.ingredientId);
    if (!ing) return sum;
    return sum + ing.marketPrice * item.qtyPerPortion;
  }, 0);

  return Math.round(rawMaterialCost + menu.otherOverheadPerPortion);
}

export function simulateDynamicBEP(
  province: ProvinceConfig,
  ingredientsList: Ingredient[]
): DynamicBEPResult {
  const menuDetails: MenuBEPDetail[] = province.menus.map((menu) => {
    const hpp = calculateMenuHPP(menu, ingredientsList);
    const marginPerPortion = Math.max(500, menu.sellingPrice - hpp);
    const marginPct = Number(((marginPerPortion / menu.sellingPrice) * 100).toFixed(1));
    const bepPortionsSolo = Math.ceil(province.dailyFixedCost / marginPerPortion);
    return {
      menu,
      hpp,
      marginPerPortion,
      marginPct,
      bepPortionsSolo,
    };
  });

  const totalEstimatedPortions = menuDetails.reduce(
    (sum, d) => sum + d.menu.estimatedDailyPortions,
    0
  );

  const weightedSellingPrice =
    menuDetails.reduce(
      (sum, d) => sum + d.menu.sellingPrice * d.menu.estimatedDailyPortions,
      0
    ) / Math.max(1, totalEstimatedPortions);

  const weightedHpp =
    menuDetails.reduce(
      (sum, d) => sum + d.hpp * d.menu.estimatedDailyPortions,
      0
    ) / Math.max(1, totalEstimatedPortions);

  const weightedContribution = Math.max(500, weightedSellingPrice - weightedHpp);
  const bepPortions = Math.ceil(province.dailyFixedCost / weightedContribution);
  const bepRevenue = Math.round(bepPortions * weightedSellingPrice);
  const todayMarginPct = Number(
    ((weightedContribution / weightedSellingPrice) * 100).toFixed(1)
  );
  const marginDeltaPct = Number(
    (todayMarginPct - province.yesterdayMarginPct).toFixed(1)
  );

  const tomorrowCapitalEstimate = ingredientsList.reduce((sum, ing) => {
    const { qtyToBuy } = calculateProcurementQty(
      ing.tomorrowPredictedPortions,
      ing.recipeUsagePerPortion,
      ing.baseSafetyStock,
      ing.currentStock,
      ing.priceChangePct
    );
    const bestPrice = ing.supplierQuotes[ing.bestSupplierId] ?? ing.marketPrice;
    return sum + Math.round(qtyToBuy * bestPrice);
  }, 0);

  return {
    bepPortions,
    bepRevenue,
    avgSellingPrice: Math.round(weightedSellingPrice),
    avgHpp: Math.round(weightedHpp),
    todayMarginPct,
    marginDeltaPct,
    tomorrowCapitalEstimate,
    menuDetails,
  };
}

export interface RankedSupplier {
  supplier: Supplier;
  unitPrice: number;
  estimatedTotalWithShipping: number;
  score: number;
}

export function rankSuppliersForIngredient(
  suppliers: Supplier[],
  ingredient: Ingredient,
  qtyNeeded = 10
): RankedSupplier[] {
  const availabilityBonus: Record<Supplier['stockAvailability'], number> = {
    'Tersedia Penuh': 0,
    'Siap Antar Pagi': 1200,
    Terbatas: 9000,
  };

  return suppliers
    .map((supplier) => {
      const unitPrice =
        ingredient.supplierQuotes[supplier.id] ?? ingredient.marketPrice;
      const estimatedTotalWithShipping =
        Math.round(unitPrice * Math.max(1, qtyNeeded)) + supplier.shippingCost;
      const score =
        estimatedTotalWithShipping +
        supplier.distanceKm * 600 +
        availabilityBonus[supplier.stockAvailability] -
        supplier.rating * 500;
      return {
        supplier,
        unitPrice,
        estimatedTotalWithShipping,
        score,
      };
    })
    .sort((a, b) => a.score - b.score);
}

export function matchProvinceByCoords(
  lat: number,
  lng: number
): { provinceId: ProvinceId; distanceKm: number } {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  let closestId: ProvinceId = 'jawa-barat';
  let minDistance = Infinity;

  (Object.keys(PROVINCE_CONFIGS) as ProvinceId[]).forEach((pid) => {
    const target = PROVINCE_CONFIGS[pid].coordinates;
    const dLat = toRad(target.lat - lat);
    const dLng = toRad(target.lng - lng);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat)) *
        Math.cos(toRad(target.lat)) *
        Math.sin(dLng / 2) ** 2;
    const distance = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    if (distance < minDistance) {
      minDistance = distance;
      closestId = pid;
    }
  });

  return {
    provinceId: closestId,
    distanceKm: Math.round(minDistance),
  };
}
