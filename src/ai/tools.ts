import { formatDecimalID, formatRupiah } from '../utils/calculations.js';
import type { Business } from './business.js';
import { portionCoverage, type Coverage } from './coverage.js';
import {
  adviseMenuPrices,
  profitOf,
  simulateProfit,
  type MenuPriceAdvice,
  type ProfitSimulation,
  type WhatIf,
} from './profit.js';
import { ordersProposal, priceProposal, type Proposal } from './proposals.js';
import { planPurchase, type PlanOptions, type PurchasePlan } from './purchasePlan.js';
import { compareSuppliers, type SupplierComparison } from './suppliers.js';
import { profitWords } from './wording.js';

type Args = Record<string, unknown>;
type Schema = Record<string, unknown>;

export interface ToolDefinition {
  name: string;
  /** What Gemini reads to decide when to use it. */
  description: string;
  parameters: Schema;
}

/** One sum by the app: the numbers, what they say in one line, and what the owner can do with them. */
export type Calculation = { summary: string; proposal?: Proposal } & (
  | { tool: 'check_stock'; result: Coverage }
  | { tool: 'plan_purchase'; result: PurchasePlan }
  | { tool: 'compare_suppliers'; result: SupplierComparison }
  | { tool: 'simulate_profit'; result: ProfitSimulation }
  | { tool: 'recommend_menu_price'; result: { advice: MenuPriceAdvice[] } }
);

/** Wrong or missing arguments. The message goes back to Gemini so it can correct itself. */
export class ToolError extends Error {}

const MAX_MONEY = 1e9;
const MAX_QTY = 10_000;
const MAX_PORTIONS = 100_000;

/* ---- Reading arguments ---- */

function numberArg(
  args: Args,
  key: string,
  range: { min: number; max: number }
): number | undefined {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < range.min || value > range.max) {
    throw new ToolError(`"${key}" harus angka antara ${range.min} dan ${range.max}.`);
  }
  return value;
}

function listArg(args: Args, key: string): unknown[] {
  const value = args[key] ?? [];
  if (!Array.isArray(value)) throw new ToolError(`"${key}" harus berupa daftar.`);
  return value;
}

function rowsArg(args: Args, key: string): Args[] {
  return listArg(args, key).map((row) => {
    if (typeof row !== 'object' || row === null) throw new ToolError(`Isi "${key}" harus objek.`);
    return row as Args;
  });
}

/** Looks something of this stall up by its id or full name. */
function idOf(what: string, ref: unknown, list: { id: string; name: string }[]): string {
  const wanted = String(ref ?? '').trim().toLowerCase();
  const item = list.find((i) => i.id === wanted || i.name.toLowerCase() === wanted);
  if (item) return item.id;
  const choices = list.map((i) => `${i.id} (${i.name})`).join(', ');
  throw new ToolError(`${what} "${String(ref ?? '')}" tidak dikenali. Pilihan: ${choices}.`);
}

const ingredientId = (business: Business, ref: unknown) => idOf('Bahan', ref, business.ingredients);
const menuId = (business: Business, ref: unknown) => idOf('Menu', ref, business.province.menus);
const supplierId = (business: Business, ref: unknown) => idOf('Pemasok', ref, business.province.suppliers);

function planOptions(business: Business, args: Args): PlanOptions {
  const items = rowsArg(args, 'items').map((row) => {
    const qty = numberArg(row, 'qty', { min: 0.1, max: MAX_QTY });
    if (qty === undefined) throw new ToolError('"qty" wajib diisi.');
    return { ingredientId: ingredientId(business, row.ingredientId), qty };
  });
  return {
    budget: numberArg(args, 'budget', { min: 1, max: MAX_MONEY }),
    portions: numberArg(args, 'portions', { min: 1, max: MAX_PORTIONS }),
    ingredientIds: listArg(args, 'ingredientIds').map((ref) => ingredientId(business, ref)),
    items: items.length ? items : undefined,
    supplierId: args.supplierId ? supplierId(business, args.supplierId) : undefined,
    excludeSupplierIds: listArg(args, 'excludeSupplierIds').map((ref) => supplierId(business, ref)),
    maxSuppliers: numberArg(args, 'maxSuppliers', { min: 1, max: 20 }),
    includeSafetyStock: args.includeSafetyStock !== false,
  };
}

function priceChange(row: Args) {
  const newPrice = numberArg(row, 'newPrice', { min: 1, max: MAX_MONEY });
  const changePct = numberArg(row, 'changePct', { min: -99, max: 1000 });
  if (newPrice === undefined && changePct === undefined) {
    throw new ToolError('Isi "newPrice" atau "changePct" untuk setiap perubahan harga.');
  }
  return { newPrice, changePct };
}

const ingredientPrices = (business: Business, args: Args): WhatIf['ingredientPrices'] =>
  rowsArg(args, 'ingredientPrices').map((row) => ({
    ingredientId: ingredientId(business, row.ingredientId),
    ...priceChange(row),
  }));

/* ---- The tools ---- */

const NUMBER = { type: 'number' };
const PERCENT_OR_PRICE = {
  newPrice: { ...NUMBER, description: 'Harga baru dalam Rupiah.' },
  changePct: { ...NUMBER, description: 'Perubahan dalam persen, misalnya 20 untuk naik 20%.' },
};

function object(properties: Record<string, Schema>, required: string[] = []): Schema {
  return { type: 'object', properties, required };
}

const list = (items: Schema, description: string): Schema => ({ type: 'array', items, description });

/** The tools for this stall. The ids of its own ingredients, dishes and suppliers are in the schema. */
export function toolDefinitions(business: Business): ToolDefinition[] {
  const oneOf = (all: { id: string; name: string }[], what: string): Schema => ({
    type: 'string',
    enum: all.map((item) => item.id),
    description: `${what}: ${all.map((item) => `${item.id} = ${item.name}`).join('; ')}.`,
  });
  const ingredient = oneOf(business.ingredients, 'ID bahan');
  const menu = oneOf(business.province.menus, 'ID menu');
  const supplier = oneOf(business.province.suppliers, 'ID pemasok');
  const ingredientPrices = list(
    object({ ingredientId: ingredient, ...PERCENT_OR_PRICE }, ['ingredientId']),
    'Harga pasar bahan yang diandaikan berubah.'
  );

  return [
    {
      name: 'check_stock',
      description:
        'Menghitung setiap bahan cukup untuk berapa porsi dan kurang berapa, untuk jumlah porsi tertentu. "stops" memberi bahan yang habis dan menu yang berhenti karenanya, "dayProfit" laba hari itu bila semua porsi yang cukup bahannya terjual.',
      parameters: object({
        portions: { ...NUMBER, description: 'Jumlah porsi yang ingin disiapkan. Kosongkan untuk besok.' },
      }),
    },
    {
      name: 'plan_purchase',
      description:
        'Menghitung belanja paling murah yang mungkin: jumlah tiap bahan, dibagi ke pemasok mana, ongkir, dan selisih dengan pemasok langganan. Dengan modal terbatas, hasilnya porsi terbanyak selama semua menu tetap dijual, dan "breakEven" memberi belanja minimal supaya hari itu balik modal. "dayProfitBefore" dan "dayProfitAfter" adalah laba hari itu tanpa dan dengan belanja ini.',
      parameters: object({
        budget: {
          ...NUMBER,
          description:
            'Modal maksimal dalam Rupiah untuk seluruh belanja, sudah termasuk ongkir. Draf yang menunggu persetujuan lalu diganti oleh rencana ini.',
        },
        portions: { ...NUMBER, description: 'Jumlah porsi yang disiapkan, bila berbeda dari biasanya.' },
        ingredientIds: list(ingredient, 'Batasi ke bahan ini saja.'),
        items: list(
          object({ ingredientId: ingredient, qty: { ...NUMBER, description: 'Jumlah dalam kg atau liter.' } }, [
            'ingredientId',
            'qty',
          ]),
          'Jumlah pasti yang dibeli. Kosongkan agar jumlahnya dihitung dari stok.'
        ),
        supplierId: { ...supplier, description: `Beli semua dari satu pemasok ini. ${supplier.description}` },
        excludeSupplierIds: list(supplier, 'Pemasok yang tidak boleh dipakai.'),
        maxSuppliers: { ...NUMBER, description: 'Jumlah pemasok paling banyak.' },
        includeSafetyStock: { type: 'boolean', description: 'false bila stok cadangan tidak perlu dibeli.' },
      }),
    },
    {
      name: 'compare_suppliers',
      description:
        'Membandingkan semua pemasok untuk satu bahan berdasarkan biaya sampai di tempat, termasuk ongkir, untuk jumlah tertentu.',
      parameters: object(
        { ingredientId: ingredient, qty: { ...NUMBER, description: 'Jumlah dalam kg atau liter.' } },
        ['ingredientId']
      ),
    },
    {
      name: 'simulate_profit',
      description:
        'Menghitung laba harian, margin, dan titik impas bila harga bahan, harga jual, jumlah porsi, atau biaya tetap berubah. Juga memberi batas harga bahan sebelum usaha merugi.',
      parameters: object({
        ingredientPrices,
        menuPrices: list(
          object({ menuId: menu, ...PERCENT_OR_PRICE }, ['menuId']),
          'Harga jual menu yang diandaikan berubah.'
        ),
        portions: { ...NUMBER, description: 'Jumlah porsi terjual per hari.' },
        volumeChangePct: { ...NUMBER, description: 'Perubahan jumlah pembeli dalam persen.' },
        fixedCost: { ...NUMBER, description: 'Biaya tetap per hari dalam Rupiah.' },
      }),
    },
    {
      name: 'recommend_menu_price',
      description:
        'Menyarankan harga jual menu supaya untung per porsi kembali seperti sebelum harga bahan naik, atau supaya mencapai margin tertentu. Bisa juga untuk kenaikan harga bahan yang baru diandaikan.',
      parameters: object({
        menuIds: list(menu, 'Batasi ke menu ini saja.'),
        targetMarginPct: { ...NUMBER, description: 'Margin yang diinginkan dalam persen dari harga jual.' },
        ingredientPrices,
      }),
    },
  ];
}

const RUNNERS: Record<Calculation['tool'], (business: Business, args: Args) => Calculation> = {
  check_stock(business, args) {
    const portions = numberArg(args, 'portions', { min: 1, max: MAX_PORTIONS });
    const result = portionCoverage(business, { portions });
    const { covered, target, stops } = result;
    return {
      tool: 'check_stock',
      result,
      summary: stops.length
        ? `Stok cukup ${covered} dari ${target} porsi, ${stops[0].name} habis duluan`
        : `Stok cukup untuk ${target} porsi`,
    };
  },

  plan_purchase(business, args) {
    const plan = planPurchase(business, planOptions(business, args));
    return {
      tool: 'plan_purchase',
      result: plan,
      summary: plan.orders.length
        ? `Belanja ${formatRupiah(plan.total)}, cukup ${plan.stallCoveredAfter} dari ${plan.target} porsi`
        : 'Tidak ada yang bisa atau perlu dibeli',
      proposal: ordersProposal(business, plan),
    };
  },

  compare_suppliers(business, args) {
    const result = compareSuppliers(
      business,
      ingredientId(business, args.ingredientId),
      numberArg(args, 'qty', { min: 0.1, max: MAX_QTY })
    );
    const { qty, unit, name } = result;
    return {
      tool: 'compare_suppliers',
      result,
      summary: `${formatDecimalID(qty)} ${unit} ${name}, sudah dengan ongkir`,
    };
  },

  simulate_profit(business, args) {
    const whatIf: WhatIf = {
      ingredientPrices: ingredientPrices(business, args),
      menuPrices: rowsArg(args, 'menuPrices').map((row) => ({
        menuId: menuId(business, row.menuId),
        ...priceChange(row),
      })),
      portions: numberArg(args, 'portions', { min: 1, max: MAX_PORTIONS }),
      volumeChangePct: numberArg(args, 'volumeChangePct', { min: -100, max: 1000 }),
      fixedCost: numberArg(args, 'fixedCost', { min: 0, max: MAX_MONEY }),
    };
    const result = simulateProfit(business, whatIf);
    if (!result.changes.length) {
      throw new ToolError('Isi minimal satu perubahan: harga bahan, harga jual, porsi, atau biaya tetap.');
    }
    // Only the selling price is in the owner's hands. The rest is a "what if".
    const isOnlyPrices =
      !whatIf.ingredientPrices?.length &&
      whatIf.portions === undefined &&
      whatIf.volumeChangePct === undefined &&
      whatIf.fixedCost === undefined;
    const prices = Object.fromEntries(result.after.menus.map((dish) => [dish.menuId, dish.price]));
    return {
      tool: 'simulate_profit',
      result,
      summary: `Dari ${profitWords(result.before.dailyProfit)} jadi ${profitWords(result.after.dailyProfit)} per hari`,
      proposal: isOnlyPrices ? priceProposal(business, prices) : undefined,
    };
  },

  recommend_menu_price(business, args) {
    const advice = adviseMenuPrices(business, {
      menuIds: listArg(args, 'menuIds').map((ref) => menuId(business, ref)),
      targetMarginPct: numberArg(args, 'targetMarginPct', { min: 1, max: 90 }),
      ingredientPrices: ingredientPrices(business, args),
    });
    const prices = Object.fromEntries(advice.map((a) => [a.menuId, a.suggestedPrice]));
    const proposal = priceProposal(business, prices);
    return {
      tool: 'recommend_menu_price',
      result: { advice },
      summary: proposal ? 'Harga jual sekarang dan yang disarankan' : 'Harga jual sekarang masih cukup',
      proposal,
    };
  },
};

/** Runs one tool on the owner's numbers. Throws a ToolError that Gemini can learn from. */
export function runTool(business: Business, name: string, args: Args): Calculation {
  if (!Object.hasOwn(RUNNERS, name)) {
    throw new ToolError(`Alat "${name}" tidak ada. Pilihan: ${Object.keys(RUNNERS).join(', ')}.`);
  }
  return RUNNERS[name as Calculation['tool']](business, args);
}

/** The state of the stall, as Gemini gets to see it before it starts. */
export function businessOverview(business: Business) {
  const coverage = portionCoverage(business);
  const profit = profitOf(business);
  return {
    stall: business.province.businessName,
    province: business.province.name,
    stock: {
      portionsNeeded: coverage.target,
      portionsCovered: coverage.covered,
      portionsCoveredWithWaitingDrafts: portionCoverage(business, { withDrafts: true }).covered,
      dayProfit: coverage.dayProfit,
      stops: coverage.stops,
      menus: coverage.menus,
      ingredients: coverage.items,
    },
    priceChanges: business.ingredients
      .filter((i) => i.marketPrice !== i.previousMarketPrice)
      .map((i) => ({
        ingredientId: i.id,
        name: i.name,
        priceBefore: i.previousMarketPrice,
        priceNow: i.marketPrice,
        changePct: i.priceChangePct,
      })),
    profit: {
      dailyProfit: profit.dailyProfit,
      portionsPerDay: profit.portions,
      breakEvenPortions: profit.bepPortions,
      marginPct: profit.marginPct,
      fixedCostPerDay: profit.fixedCost,
      menus: profit.menus,
    },
    waitingDrafts: business.orders
      .filter((order) => order.status === 'Menunggu Persetujuan')
      .map((order) => ({
        supplier: order.supplierName,
        items: order.items.map(({ name, qty, unit, subtotal }) => ({ name, qty, unit, subtotal })),
        shippingCost: order.shippingCost,
        total: order.totalAmount,
      })),
  };
}
