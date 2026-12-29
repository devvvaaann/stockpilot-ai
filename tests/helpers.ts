import { loadBusiness, type Business } from '../src/ai/business.js';
import { PROVINCE_CONFIGS } from '../src/data/provinces.js';
import type { Ingredient, ProvinceId, PurchaseOrder } from '../src/types/stockpilot.js';

export const PROVINCES = Object.keys(PROVINCE_CONFIGS) as ProvinceId[];

/** A stall with a copy of the app's own starting data, plus whatever a test wants to change. */
export function stall(
  provinceId: ProvinceId = 'jawa-barat',
  changes: {
    ingredient?: Record<string, Partial<Ingredient>>;
    orders?: PurchaseOrder[];
    menuPrices?: Record<string, number>;
  } = {}
): Business {
  const ingredients = structuredClone(PROVINCE_CONFIGS[provinceId].ingredients).map((ing) => ({
    ...ing,
    ...changes.ingredient?.[ing.id],
  }));
  return structuredClone(
    loadBusiness({
      provinceId,
      ingredients,
      orders: changes.orders ?? [],
      menuPrices: changes.menuPrices ?? {},
    })
  );
}

export function draftOrder(
  provinceId: ProvinceId,
  supplierId: string,
  items: Record<string, number>,
  status: PurchaseOrder['status'] = 'Menunggu Persetujuan'
): PurchaseOrder {
  const province = PROVINCE_CONFIGS[provinceId];
  const supplier = province.suppliers.find((s) => s.id === supplierId)!;
  const lines = Object.entries(items).map(([ingredientId, qty]) => {
    const ing = province.ingredients.find((i) => i.id === ingredientId)!;
    const unitPrice = ing.supplierQuotes[supplierId];
    return { ingredientId, name: ing.name, qty, unit: ing.unit, unitPrice, subtotal: Math.round(qty * unitPrice) };
  });
  return {
    id: `po-${supplierId}-${status}`,
    poNumber: 'PO-UJI-1001',
    createdAt: '06.15 WIB',
    provinceId,
    supplierId,
    supplierName: supplier.name,
    supplierCity: supplier.city,
    supplierPhone: supplier.phone,
    items: lines,
    shippingCost: supplier.shippingCost,
    totalAmount: lines.reduce((s, l) => s + l.subtotal, 0) + supplier.shippingCost,
    status,
    triggerTitle: 'Uji',
    riskBadge: 'Uji',
    agentReasoning: '',
    bepBefore: 0,
    bepAfter: 0,
    savingsAmount: 0,
  };
}
