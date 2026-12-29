import type { Ingredient, ProvinceConfig, PurchaseOrder } from '../types/stockpilot.js';
import { simulateDynamicBEP } from '../utils/calculations.js';
import type { Business } from './business.js';
import { waitingDraftQty } from './coverage.js';
import type { PlanOrder, PurchasePlan } from './purchasePlan.js';

/** Changes the AI may suggest. Nothing happens until the owner taps the button on the card. */
export type Proposal = OrdersProposal | StockProposal | MenuPriceProposal;

export interface OrdersProposal {
  id: string;
  kind: 'orders';
  orders: PlanOrder[];
  total: number;
  /** Portions the whole stall can sell before and after, out of the portions wanted. */
  target: number;
  coveredBefore: number;
  coveredAfter: number;
  /** Whether `coveredBefore` includes goods in drafts that are still waiting. */
  countsDrafts: boolean;
  usualSupplier: PurchasePlan['usualSupplier'];
  /** Ids of waiting drafts that these orders take the place of. */
  replaces: string[];
  /** The numbers this was worked out from, see `planBasis`. */
  basis: string;
}

export interface StockProposal {
  id: string;
  kind: 'stock';
  changes: { ingredientId: string; name: string; unit: string; from: number; to: number }[];
}

export interface MenuPriceProposal {
  id: string;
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

/** Stock, waiting drafts and supplier prices: when one changes, a shopping plan no longer fits. */
export function planBasis({ province, ingredients, orders }: Business): string {
  const drafts = waitingDraftQty(orders);
  return ingredients
    .map((ing) =>
      [
        ing.currentStock,
        (drafts[ing.id] ?? 0).toFixed(2),
        ...province.suppliers.map((supplier) => ing.supplierQuotes[supplier.id]),
      ].join(' ')
    )
    .join('|');
}

/** Whether the numbers on a card have changed since it was made. */
export function isOutdated(proposal: Proposal, business: Business): boolean {
  switch (proposal.kind) {
    case 'orders':
      return proposal.basis !== planBasis(business);
    case 'stock':
      return proposal.changes.some(
        (c) => business.ingredients.find((i) => i.id === c.ingredientId)?.currentStock !== c.from
      );
    case 'menu_price':
      return proposal.changes.some(
        (c) => business.province.menus.find((m) => m.id === c.menuId)?.sellingPrice !== c.from
      );
  }
}

let made = 0;

export function newProposalId(): string {
  made += 1;
  return `usul-${Date.now().toString(36)}-${made}`;
}

/** The parts of the app's data that a card can change. */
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
      riskBadge: 'Rencana dari Tanya AI',
      agentReasoning: `Bagian dari rencana belanja ${proposal.orders.length} pemasok. Stok cukup ${proposal.coveredBefore} porsi sebelum dan ${proposal.coveredAfter} porsi sesudah belanja.`,
      bepBefore: bepPortions,
      bepAfter: bepPortions,
      savingsAmount: share,
    };
  });
}

/** What the data looks like after the owner taps the button on a card. */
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
    case 'stock':
      return {
        ...data,
        ingredients: data.ingredients.map((ing) => {
          const change = proposal.changes.find((c) => c.ingredientId === ing.id);
          return change ? { ...ing, currentStock: change.to } : ing;
        }),
      };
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
