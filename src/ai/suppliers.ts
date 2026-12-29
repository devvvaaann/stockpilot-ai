import type { Supplier } from '../types/stockpilot.js';
import { calculateProcurementQty } from '../utils/calculations.js';
import type { Business } from './business.js';
import { roundUpQty } from './coverage.js';

export interface SupplierOffer {
  supplierId: string;
  name: string;
  city: string;
  distanceKm: number;
  rating: number;
  availability: Supplier['stockAvailability'];
  isUsual: boolean;
  unitPrice: number;
  shippingCost: number;
  /** Goods plus delivery. */
  total: number;
  /** How much more this costs than the first offer. */
  extraCost: number;
}

export interface SupplierComparison {
  ingredientId: string;
  name: string;
  unit: string;
  qty: number;
  offers: SupplierOffer[];
}

/** Ranks suppliers by what an amount really costs with delivery. Limited stock goes last. */
export function compareSuppliers(
  business: Business,
  ingredientId: string,
  qty?: number
): SupplierComparison {
  const ing = business.ingredients.find((i) => i.id === ingredientId)!;
  const { qtyToBuy } = calculateProcurementQty(
    ing.tomorrowPredictedPortions,
    ing.recipeUsagePerPortion,
    ing.baseSafetyStock,
    ing.currentStock,
    ing.priceChangePct
  );
  const amount =
    qty ?? (qtyToBuy || roundUpQty(ing.tomorrowPredictedPortions * ing.recipeUsagePerPortion));

  const offers = business.province.suppliers
    .map((supplier) => {
      const unitPrice = ing.supplierQuotes[supplier.id] ?? ing.marketPrice;
      return {
        supplierId: supplier.id,
        name: supplier.name,
        city: supplier.city,
        distanceKm: supplier.distanceKm,
        rating: supplier.rating,
        availability: supplier.stockAvailability,
        isUsual: Boolean(supplier.isRegular),
        unitPrice,
        shippingCost: supplier.shippingCost,
        total: Math.round(amount * unitPrice) + supplier.shippingCost,
      };
    })
    .sort(
      (a, b) =>
        Number(a.availability === 'Terbatas') - Number(b.availability === 'Terbatas') ||
        a.total - b.total
    );

  return {
    ingredientId: ing.id,
    name: ing.name,
    unit: ing.unit,
    qty: amount,
    offers: offers.map((offer) => ({ ...offer, extraCost: offer.total - offers[0].total })),
  };
}
