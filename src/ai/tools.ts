import { formatDecimalID, formatRupiah } from '../utils/calculations.js';
import type { Business } from './business.js';
import { portionCoverage, type Coverage } from './coverage.js';
import { findIngredient, findMenu, findSupplier } from './names.js';
import { adviseMenuPrices, profitOf, simulateProfit, type WhatIf } from './profit.js';
import { newProposalId, planBasis, type Proposal } from './proposals.js';
import { planPurchase, type PlanOptions, type PurchasePlan } from './purchasePlan.js';
import { compareSuppliers } from './suppliers.js';
import { profitWords } from './wording.js';

type Args = Record<string, unknown>;
type Schema = Record<string, unknown>;

export interface ToolDefinition {
  name: string;
  /** What the owner reads while the tool runs. */
  label: string;
  /** What the model reads to decide when to use it. */
  description: string;
  parameters: Schema;
}

export interface ToolOutcome {
  /** Numbers for the model. */
  result: object;
  /** One line for the owner: what was found. */
  summary: string;
  proposal?: Proposal;
}

/** Wrong or missing arguments. The message goes back to the model so it can correct itself. */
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

function requiredNumber(args: Args, key: string, range: { min: number; max: number }): number {
  const value = numberArg(args, key, range);
  if (value === undefined) throw new ToolError(`"${key}" wajib diisi.`);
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

function known<T extends { id: string; name: string }>(
  what: string,
  ref: unknown,
  list: T[],
  find: (ref: string) => T | undefined
): T {
  const item = typeof ref === 'string' ? find(ref) : undefined;
  if (item) return item;
  const choices = list.map((i) => `${i.id} (${i.name})`).join(', ');
  throw new ToolError(`${what} "${String(ref ?? '')}" tidak dikenali. Pilihan: ${choices}.`);
}

const ingredientOf = (business: Business, ref: unknown) =>
  known('Bahan', ref, business.ingredients, (r) => findIngredient(business, r));
const menuOf = (business: Business, ref: unknown) =>
  known('Menu', ref, business.province.menus, (r) => findMenu(business, r));
const supplierOf = (business: Business, ref: unknown) =>
  known('Pemasok', ref, business.province.suppliers, (r) => findSupplier(business, r));

function planOptions(business: Business, args: Args): PlanOptions {
  const items = rowsArg(args, 'items').map((row) => ({
    ingredientId: ingredientOf(business, row.ingredientId).id,
    qty: requiredNumber(row, 'qty', { min: 0.1, max: MAX_QTY }),
  }));
  return {
    budget: numberArg(args, 'budget', { min: 1, max: MAX_MONEY }),
    portions: numberArg(args, 'portions', { min: 1, max: MAX_PORTIONS }),
    ingredientIds: listArg(args, 'ingredientIds').map((ref) => ingredientOf(business, ref).id),
    items: items.length ? items : undefined,
    supplierId: args.supplierId ? supplierOf(business, args.supplierId).id : undefined,
    excludeSupplierIds: listArg(args, 'excludeSupplierIds').map((ref) => supplierOf(business, ref).id),
    maxSuppliers: numberArg(args, 'maxSuppliers', { min: 1, max: 20 }),
    includeSafetyStock: args.includeSafetyStock !== false,
  };
}

function ingredientPrices(business: Business, args: Args): WhatIf['ingredientPrices'] {
  return rowsArg(args, 'ingredientPrices').map((row) => ({
    ingredientId: ingredientOf(business, row.ingredientId).id,
    ...priceChange(row),
  }));
}

function priceChange(row: Args) {
  const newPrice = numberArg(row, 'newPrice', { min: 1, max: MAX_MONEY });
  const changePct = numberArg(row, 'changePct', { min: -99, max: 1000 });
  if (newPrice === undefined && changePct === undefined) {
    throw new ToolError('Isi "newPrice" atau "changePct" untuk setiap perubahan harga.');
  }
  return { newPrice, changePct };
}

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
  const purchase = object({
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
      'Jumlah pasti yang diminta pemilik. Kosongkan agar jumlahnya dihitung dari stok.'
    ),
    supplierId: { ...supplier, description: `Beli semua dari satu pemasok ini. ${supplier.description}` },
    excludeSupplierIds: list(supplier, 'Pemasok yang tidak boleh dipakai.'),
    maxSuppliers: { ...NUMBER, description: 'Jumlah pemasok paling banyak.' },
    includeSafetyStock: { type: 'boolean', description: 'false bila stok cadangan tidak perlu dibeli.' },
  });

  return [
    {
      name: 'get_business_overview',
      label: 'Melihat kondisi warung',
      description:
        'Ringkasan keadaan usaha sekarang: stok cukup untuk berapa porsi, bahan yang habis duluan, perubahan harga bahan, laba, titik impas, belanja yang dibutuhkan, dan draf pesanan. Pakai untuk pertanyaan umum seperti "hari ini harus apa".',
      parameters: object({}),
    },
    {
      name: 'check_stock',
      label: 'Menghitung stok jadi porsi',
      description:
        'Menghitung setiap bahan cukup untuk berapa porsi dan kurang berapa, untuk besok atau untuk jumlah porsi tertentu. "stops" memberi bahan yang habis dan menu yang berhenti karenanya, "dayProfit" laba hari itu bila semua porsi yang cukup bahannya terjual.',
      parameters: object({
        portions: { ...NUMBER, description: 'Jumlah porsi yang ingin disiapkan.' },
        ingredientIds: list(ingredient, 'Batasi ke bahan ini saja.'),
      }),
    },
    {
      name: 'plan_purchase',
      label: 'Mencari belanja termurah',
      description:
        'Menghitung belanja paling murah yang mungkin: jumlah tiap bahan, dibagi ke pemasok mana, ongkir, dan selisih dengan pemasok langganan. Dengan modal terbatas, hasilnya porsi terbanyak selama semua menu tetap dijual, dan "breakEven" memberi belanja minimal supaya hari itu balik modal. "dayProfitBefore" dan "dayProfitAfter" adalah laba hari itu tanpa dan dengan belanja ini. Hanya menghitung, tidak membuat pesanan.',
      parameters: purchase,
    },
    {
      name: 'compare_suppliers',
      label: 'Membandingkan pemasok',
      description:
        'Membandingkan semua pemasok untuk satu bahan berdasarkan biaya sampai di tempat, termasuk ongkir, untuk jumlah tertentu.',
      parameters: object(
        { ingredientId: ingredient, qty: { ...NUMBER, description: 'Jumlah dalam kg atau liter.' } },
        ['ingredientId']
      ),
    },
    {
      name: 'simulate_profit',
      label: 'Menghitung dampak ke untung',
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
      label: 'Menghitung harga jual',
      description:
        'Menyarankan harga jual menu supaya untung per porsi kembali seperti sebelum harga bahan naik, atau supaya mencapai margin tertentu. Bisa juga untuk kenaikan harga bahan yang baru diandaikan.',
      parameters: object({
        menuIds: list(menu, 'Batasi ke menu ini saja.'),
        targetMarginPct: { ...NUMBER, description: 'Margin yang diinginkan dalam persen dari harga jual.' },
        ingredientPrices,
      }),
    },
    {
      name: 'list_orders',
      label: 'Melihat daftar pesanan',
      description: 'Daftar draf pesanan yang menunggu persetujuan dan pesanan yang sudah terkirim ke pemasok.',
      parameters: object({}),
    },
    {
      name: 'propose_purchase_order',
      label: 'Menyiapkan draf pesanan',
      description:
        'Menyiapkan kartu pesanan dengan perhitungan yang sama seperti plan_purchase. Pemilik harus menekan tombol di kartu sebelum pesanan masuk ke daftar. Pakai bila pemilik ingin memesan atau meminta rencana belanja.',
      parameters: purchase,
    },
    {
      name: 'propose_stock_update',
      label: 'Menyiapkan catatan stok',
      description:
        'Menyiapkan kartu untuk mencatat sisa stok yang disebut pemilik. Stok baru berubah setelah pemilik menekan tombol.',
      parameters: object(
        {
          changes: list(
            object(
              { ingredientId: ingredient, newStock: { ...NUMBER, description: 'Sisa stok sekarang.' } },
              ['ingredientId', 'newStock']
            ),
            'Bahan yang stoknya dicatat.'
          ),
        },
        ['changes']
      ),
    },
    {
      name: 'propose_menu_price',
      label: 'Menyiapkan harga jual baru',
      description:
        'Menyiapkan kartu untuk mengganti harga jual menu. Harga baru berlaku setelah pemilik menekan tombol.',
      parameters: object(
        {
          changes: list(
            object({ menuId: menu, newPrice: { ...NUMBER, description: 'Harga jual baru dalam Rupiah.' } }, [
              'menuId',
              'newPrice',
            ]),
            'Menu yang harganya diganti.'
          ),
        },
        ['changes']
      ),
    },
  ];
}

function stockSummary({ covered, target, stops }: Coverage): string {
  if (!stops.length) return `Stok cukup untuk ${target} porsi`;
  return `Stok cukup ${covered} dari ${target} porsi, ${stops[0].name} habis duluan`;
}

function planSummary(plan: PurchasePlan): string {
  if (!plan.orders.length) return 'Tidak ada yang bisa atau perlu dibeli';
  return `${plan.orders.length} pemasok, total ${formatRupiah(plan.total)}, cukup ${plan.stallCoveredAfter} porsi`;
}

const RUNNERS: Record<string, (business: Business, args: Args) => ToolOutcome> = {
  get_business_overview(business) {
    const coverage = portionCoverage(business);
    const withDrafts = portionCoverage(business, { withDrafts: true });
    const profit = profitOf(business);
    const plan = planPurchase(business);
    const waiting = business.orders.filter((o) => o.status === 'Menunggu Persetujuan');
    return {
      result: {
        stall: business.province.businessName,
        province: business.province.name,
        stock: {
          portionsNeeded: coverage.target,
          portionsCovered: coverage.covered,
          portionsCoveredWithWaitingDrafts: withDrafts.covered,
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
        shopping: {
          total: plan.total,
          suppliers: plan.orders.map((o) => o.supplierName),
          usualSupplier: plan.usualSupplier,
          toBreakEven: plan.breakEven,
        },
        orders: {
          waitingForApproval: waiting.length,
          waitingTotal: waiting.reduce((sum, o) => sum + o.totalAmount, 0),
        },
      },
      summary: stockSummary(coverage),
    };
  },

  check_stock(business, args) {
    const portions = numberArg(args, 'portions', { min: 1, max: MAX_PORTIONS });
    const ids = listArg(args, 'ingredientIds').map((ref) => ingredientOf(business, ref).id);
    const coverage = portionCoverage(business, { portions });
    const items = coverage.items.filter((item) => !ids.length || ids.includes(item.ingredientId));
    return {
      result: { ...coverage, items },
      summary: stockSummary(coverage),
    };
  },

  plan_purchase(business, args) {
    const plan = planPurchase(business, planOptions(business, args));
    return { result: plan, summary: planSummary(plan) };
  },

  compare_suppliers(business, args) {
    const ing = ingredientOf(business, args.ingredientId);
    const comparison = compareSuppliers(
      business,
      ing.id,
      numberArg(args, 'qty', { min: 0.1, max: MAX_QTY })
    );
    const [best] = comparison.offers;
    return {
      result: comparison,
      summary: `${formatDecimalID(comparison.qty)} ${ing.unit} ${ing.name} termurah di ${best.name}, ${formatRupiah(best.total)}`,
    };
  },

  simulate_profit(business, args) {
    const whatIf: WhatIf = {
      ingredientPrices: ingredientPrices(business, args),
      menuPrices: rowsArg(args, 'menuPrices').map((row) => ({
        menuId: menuOf(business, row.menuId).id,
        ...priceChange(row),
      })),
      portions: numberArg(args, 'portions', { min: 1, max: MAX_PORTIONS }),
      volumeChangePct: numberArg(args, 'volumeChangePct', { min: -100, max: 1000 }),
      fixedCost: numberArg(args, 'fixedCost', { min: 0, max: MAX_MONEY }),
    };
    const simulation = simulateProfit(business, whatIf);
    if (!simulation.changes.length) {
      throw new ToolError('Isi minimal satu perubahan: harga bahan, harga jual, porsi, atau biaya tetap.');
    }
    return {
      result: simulation,
      summary: `Dari ${profitWords(simulation.before.dailyProfit)} jadi ${profitWords(simulation.after.dailyProfit)} per hari`,
    };
  },

  recommend_menu_price(business, args) {
    const advice = adviseMenuPrices(business, {
      menuIds: listArg(args, 'menuIds').map((ref) => menuOf(business, ref).id),
      targetMarginPct: numberArg(args, 'targetMarginPct', { min: 1, max: 90 }),
      ingredientPrices: ingredientPrices(business, args),
    });
    const rises = advice.filter((a) => a.suggestedPrice > a.currentPrice);
    return {
      result: { advice },
      summary: rises.length
        ? rises.map((a) => `${a.name} ${formatRupiah(a.suggestedPrice)}`).join(', ')
        : 'Harga jual sekarang masih cukup',
    };
  },

  list_orders(business) {
    const describe = (status: string) =>
      business.orders
        .filter((o) => o.status === status)
        .map((o) => ({
          poNumber: o.poNumber,
          supplier: o.supplierName,
          items: o.items.map((i) => ({ name: i.name, qty: i.qty, unit: i.unit, subtotal: i.subtotal })),
          shippingCost: o.shippingCost,
          total: o.totalAmount,
        }));
    const waitingForApproval = describe('Menunggu Persetujuan');
    const sent = describe('Terkirim ke Pemasok');
    return {
      result: { waitingForApproval, sent },
      summary: `${waitingForApproval.length} menunggu persetujuan, ${sent.length} sudah terkirim`,
    };
  },

  propose_purchase_order(business, args) {
    const plan = planPurchase(business, planOptions(business, args));
    if (!plan.orders.length) {
      const enough = plan.inDrafts.length
        ? 'Tidak ada yang perlu dibeli lagi, asal pemilik menyetujui draf yang menunggu persetujuan.'
        : 'Tidak ada yang perlu dibeli, stok sudah cukup.';
      const note =
        plan.coveredBefore < plan.target
          ? `Modal belum cukup untuk menambah satu porsi pun. Minimal ${formatRupiah(plan.smallestUsefulBudget)}.`
          : enough;
      return { result: { note, plan }, summary: note };
    }
    return {
      result: { note: 'Kartu pesanan sudah tampil dan menunggu tombol dari pemilik.', plan },
      summary: planSummary(plan),
      proposal: {
        id: newProposalId(),
        kind: 'orders',
        orders: plan.orders,
        total: plan.total,
        target: plan.target,
        coveredBefore: plan.stallCoveredBefore,
        coveredAfter: plan.stallCoveredAfter,
        countsDrafts: business.orders.some(
          (o) => o.status === 'Menunggu Persetujuan' && !plan.replacedDrafts.orderIds.includes(o.id)
        ),
        usualSupplier: plan.usualSupplier,
        replaces: plan.replacedDrafts.orderIds,
        basis: planBasis(business),
      },
    };
  },

  propose_stock_update(business, args) {
    const changes = rowsArg(args, 'changes').map((row) => {
      const ing = ingredientOf(business, row.ingredientId);
      const to = requiredNumber(row, 'newStock', { min: 0, max: MAX_QTY });
      if (to > ing.maxCapacity) {
        throw new ToolError(
          `Gudang hanya muat ${formatDecimalID(ing.maxCapacity)} ${ing.unit} ${ing.name}. Pastikan jumlahnya ke pemilik.`
        );
      }
      return { ingredientId: ing.id, name: ing.name, unit: ing.unit, from: ing.currentStock, to };
    });
    if (!changes.length) throw new ToolError('Isi minimal satu bahan di "changes".');
    return {
      result: { note: 'Kartu stok sudah tampil dan menunggu tombol dari pemilik.', changes },
      summary: changes.map((c) => `${c.name} ${formatDecimalID(c.to)} ${c.unit}`).join(', '),
      proposal: { id: newProposalId(), kind: 'stock', changes },
    };
  },

  propose_menu_price(business, args) {
    const { menus } = profitOf(business);
    const changes = rowsArg(args, 'changes').map((row) => {
      const menu = menuOf(business, row.menuId);
      const to = requiredNumber(row, 'newPrice', { min: 500, max: MAX_MONEY });
      const { hpp, profitPerPortion } = menus.find((m) => m.menuId === menu.id)!;
      return {
        menuId: menu.id,
        name: menu.name,
        from: menu.sellingPrice,
        to,
        profitFrom: profitPerPortion,
        profitTo: to - hpp,
      };
    });
    if (!changes.length) throw new ToolError('Isi minimal satu menu di "changes".');
    return {
      result: { note: 'Kartu harga sudah tampil dan menunggu tombol dari pemilik.', changes },
      summary: changes.map((c) => `${c.name} ${formatRupiah(c.to)}`).join(', '),
      proposal: { id: newProposalId(), kind: 'menu_price', changes },
    };
  },
};

/** Runs one tool on the owner's numbers. Throws a ToolError the model can learn from. */
export function runTool(business: Business, name: string, args: Args): ToolOutcome {
  if (!Object.hasOwn(RUNNERS, name)) {
    throw new ToolError(`Alat "${name}" tidak ada. Pilihan: ${Object.keys(RUNNERS).join(', ')}.`);
  }
  return RUNNERS[name](business, args);
}
