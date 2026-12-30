import type { Ingredient, ProvinceConfig, PurchaseOrder } from '../types/stockpilot.js';
import { simulateDynamicBEP } from '../utils/calculations.js';
import type { Business } from './business.js';
import { profitOf } from './profit.js';
import type { PlanOrder, PurchasePlan } from './purchasePlan.js';

/** A change that belongs to a suggestion. Nothing happens until the owner taps its button. */
export type Proposal = OrdersProposal | MenuPriceProposal;

export interface OrdersProposal {
  kind: 'orders';
  orders: PlanOrder[];
  total: number;
  /** Portions the whole stall can sell before and after, out of the portions wanted. */
  target: number;
  coveredBefore: number;
  coveredAfter: number;
  usualSupplier: PurchasePlan['usualSupplier'];
  /** Ids of waiting drafts that these orders take the place of. */
  replaces: string[];
}

export interface MenuPriceProposal {
  kind: 'menu_price';
  changes: {
    menuId: string;
    name: string;
    from: number;
    to: number;
    /** Profit per portion at the old and the new price. */
    profitFrom: number;
    profitTo: number;
  }[];
}

/** Turns a shopping plan into drafts the owner can accept. Nothing when it buys nothing. */
export function ordersProposal(business: Business, plan: PurchasePlan): OrdersProposal | undefined {
  if (!plan.orders.length) return undefined;
  return {
    kind: 'orders',
    orders: plan.orders,
    total: plan.total,
    target: plan.target,
    coveredBefore: plan.stallCoveredBefore,
    coveredAfter: plan.stallCoveredAfter,
    usualSupplier: plan.usualSupplier,
    replaces: plan.replacedDrafts.orderIds,
  };
}

/** New selling prices, by menu id. Nothing when no price really changes. */
export function priceProposal(
  business: Business,
  prices: Record<string, number>
): MenuPriceProposal | undefined {
  const changes = profitOf(business).menus.flatMap((dish) => {
    const to = prices[dish.menuId] ?? dish.price;
    if (to === dish.price) return [];
    return [
      {
        menuId: dish.menuId,
        name: dish.name,
        from: dish.price,
        to,
        profitFrom: dish.profitPerPortion,
        profitTo: to - dish.hpp,
      },
    ];
  });
  return changes.length ? { kind: 'menu_price', changes } : undefined;
}

/** The parts of the app's data that a proposal can change. */
export interface AppData {
  ingredients: Ingredient[];
  orders: PurchaseOrder[];
  menuPrices: Record<string, number>;
}

function freePoNumber(province: ProvinceConfig, taken: Set<string>): string {
  const prefix = `PO-${province.shortLabel.toUpperCase()}-`;
  let number: string;
  do {
    number = prefix + Math.floor(1000 + Math.random() * 9000);
  } while (taken.has(number));
  taken.add(number);
  return number;
}

function draftOrders(data: AppData, proposal: OrdersProposal, province: ProvinceConfig, now: Date) {
  const taken = new Set(data.orders.map((order) => order.poNumber));
  const time = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const { bepPortions } = simulateDynamicBEP(province, data.ingredients);
  const saving = Math.max(0, proposal.usualSupplier?.saving ?? 0);
  let savingLeft = saving;

  return proposal.orders.map((order, i): PurchaseOrder => {
    const supplier = province.suppliers.find((s) => s.id === order.supplierId)!;
    // The saving belongs to the plan as a whole, so each draft gets its share of it.
    const isLast = i === proposal.orders.length - 1;
    const share = isLast ? savingLeft : Math.round((saving * order.total) / proposal.total);
    savingLeft -= share;
    return {
      id: `po-ai-${now.getTime()}-${i}`,
      poNumber: freePoNumber(province, taken),
      createdAt: `${time} WIB`,
      provinceId: province.id,
      supplierId: supplier.id,
      supplierName: supplier.name,
      supplierCity: supplier.city,
      supplierPhone: supplier.phone,
      items: order.lines.map((line) => ({ ...line, unit: line.unit as Ingredient['unit'] })),
      shippingCost: order.shippingCost,
      totalAmount: order.total,
      status: 'Menunggu Persetujuan',
      triggerTitle: `Belanja sampai ${proposal.coveredAfter} porsi`,
      riskBadge: 'Rencana dari Saran',
      agentReasoning: `Bagian dari rencana belanja ${proposal.orders.length} pemasok. Stok cukup ${proposal.coveredBefore} porsi sebelum dan ${proposal.coveredAfter} porsi sesudah belanja.`,
      bepBefore: bepPortions,
      bepAfter: bepPortions,
      savingsAmount: share,
    };
  });
}

/** What the data looks like after the owner taps the button. */
export function applyProposal(
  data: AppData,
  proposal: Proposal,
  province: ProvinceConfig,
  now: Date
): AppData {
  switch (proposal.kind) {
    case 'orders': {
      const kept = data.orders.map((order) =>
        proposal.replaces.includes(order.id) && order.status === 'Menunggu Persetujuan'
          ? { ...order, status: 'Diabaikan' as const }
          : order
      );
      return { ...data, orders: [...draftOrders(data, proposal, province, now), ...kept] };
    }
    case 'menu_price':
      return {
        ...data,
        menuPrices: {
          ...data.menuPrices,
          ...Object.fromEntries(proposal.changes.map((c) => [c.menuId, c.to])),
        },
      };
  }
}
