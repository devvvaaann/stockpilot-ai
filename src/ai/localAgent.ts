import type { Business } from './business.js';
import type { ChatEvent, ChatTurn } from './chat.js';
import type { Coverage } from './coverage.js';
import type { MenuPriceAdvice, ProfitSimulation, ProfitSummary } from './profit.js';
import type { PlanOptions, PurchasePlan } from './purchasePlan.js';
import type { SupplierComparison } from './suppliers.js';
import { runTool, toolDefinitions } from './tools.js';
import { understand, type Request } from './understand.js';
import { amount, percent, profitWords, rupiah } from './wording.js';

/**
 * The assistant without Gemini: fixed rules pick the tools and write the answer.
 * It understands less, but works offline, costs nothing and uses the same sums.
 */

type Use = (tool: string, args?: object) => object;
type Answer = (string | false | null | undefined)[];

const bullets = (lines: string[]) => lines.map((line) => `- ${line}`).join('\n');
const listNames = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} dan ${names.at(-1)}` : names[0];

const EXAMPLES = bullets([
  'Modal 500rb, beli apa dulu?',
  'Kalau ayam naik 20%, untung saya jadi berapa?',
  'Geprek sebaiknya dijual berapa?',
  'Pemasok cabai paling murah di mana?',
  'Ayam sisa 3 kg',
]);

/* ---- Sentences about a result ---- */

function planSentences(plan: PurchasePlan, options: PlanOptions): Answer {
  const { usualSupplier: usual, singleSupplier: single } = plan;
  if (!plan.orders.length) {
    return plan.coveredBefore < plan.target
      ? [
          `Modal ${rupiah(plan.budget ?? 0)} belum cukup untuk menambah satu porsi pun. Minimal ${rupiah(plan.smallestUsefulBudget)}, sudah dengan ongkir.`,
        ]
      : [`Tidak perlu belanja. Stok sudah cukup untuk ${plan.target} porsi beserta cadangannya.`];
  }

  const from =
    plan.orders.length > 1 ? `dari ${plan.orders.length} pemasok` : `di ${plan.orders[0].supplierName}`;
  const complete = plan.coveredAfter >= plan.target;
  const inDrafts = plan.inDrafts.map((i) => `${i.name} ${amount(i.qty, i.unit)}`).join(', ');
  let verdict: string;
  if (options.items) {
    verdict = `Pesanan ini ${rupiah(plan.total)} ${from}, ongkir sudah termasuk.`;
  } else if (plan.budget !== null && !complete) {
    verdict = `Dengan modal ${rupiah(plan.budget)}, stok bisa cukup untuk **${plan.stallCoveredAfter} dari ${plan.target} porsi**, dari ${plan.stallCoveredBefore} sekarang. Sisa uang ${rupiah(plan.budgetLeft ?? 0)}.`;
  } else if (plan.budget !== null) {
    const spare = plan.safetyShare === 1 ? ' beserta cadangan penuh' : plan.safetyShare > 0 ? ' dan sebagian cadangan' : '';
    verdict = `Modal ${rupiah(plan.budget)} cukup untuk **${plan.target} porsi**${spare}. Belanjanya ${rupiah(plan.total)} ${from}, sisa uang ${rupiah(plan.budgetLeft ?? 0)}.`;
  } else {
    verdict = `Belanja termurah untuk **${plan.target} porsi** ${rupiah(plan.total)} ${from}, ongkir sudah termasuk.`;
  }

  return [
    verdict,
    plan.stallCoveredAfter < plan.target &&
      `Setelah itu yang habis duluan ${plan.nextToRunOut}, di ${plan.stallCoveredAfter} porsi.` +
        (options.items || complete ? '' : ` Untuk ${plan.target} porsi perlu ${rupiah(plan.needTotal)}.`),
    usual && usual.saving > 0 && `Lebih hemat ${rupiah(usual.saving)} dibanding beli semuanya di ${usual.name}.`,
    usual &&
      usual.saving < 0 &&
      `Di ${usual.name} sebenarnya lebih murah ${rupiah(-usual.saving)}, tapi stoknya terbatas.`,
    single &&
      `Kalau mau satu pemasok saja: ${single.name}, ${rupiah(single.total)} (lebih mahal ${rupiah(single.extraCost)}).`,
    inDrafts &&
      (options.items
        ? `Ingat, di draf yang menunggu sudah ada ${inDrafts}.`
        : `Sudah dikurangi draf yang menunggu persetujuan: ${inDrafts}.`),
    plan.replacedDrafts.total > 0 &&
      `Draf lama ${rupiah(plan.replacedDrafts.total)} diganti rencana ini, supaya semua belanja masuk modal.`,
    ...plan.overCapacity.map(
      (o) => `Perhatian, gudang hanya muat ${amount(o.capacity, o.unit)} ${o.name}, nanti jadi ${amount(o.after, o.unit)}.`
    ),
  ];
}

function breakEvenSentence({ before, after }: ProfitSimulation): string | null {
  if (after.bepPortions === null) return 'Setiap porsi sudah rugi, jadi berapa pun yang terjual tidak akan balik modal.';
  if (before.bepPortions === after.bepPortions) {
    return after.portions === before.portions ? null : `Balik modal tetap di ${after.bepPortions} porsi.`;
  }
  if (before.bepPortions === null) return `Balik modal jadi di ${after.bepPortions} porsi.`;
  return `Balik modal bergeser dari ${before.bepPortions} ke ${after.bepPortions} porsi, sedangkan yang terjual ${after.portions} porsi per hari.`;
}

function simulationVerdict({ before, after, profitChange }: ProfitSimulation): string {
  const was = profitWords(before.dailyProfit);
  const becomes = profitWords(after.dailyProfit);
  if (profitChange === 0) return `Laba harian tetap ${becomes}.`;
  if (profitChange > 0) return `Jadi **${becomes} per hari**, dari ${was} sekarang.`;
  return after.dailyProfit >= 0
    ? `Masih **${becomes} per hari**, turun dari ${was}.`
    : `Jadi **${becomes} per hari**, padahal sekarang ${was}.`;
}

function adviceSentence(a: MenuPriceAdvice, target?: number): string {
  if (a.suggestedPrice === a.currentPrice) {
    return `${a.name}: tetap ${rupiah(a.currentPrice)}. HPP ${rupiah(a.hpp)}, untung ${rupiah(a.profitPerPortion)} per porsi (${percent(a.marginPct)}).`;
  }
  const result = `HPP ${rupiah(a.hpp)}, jadi untung ${rupiah(a.newProfitPerPortion)} per porsi (${percent(a.newMarginPct)})`;
  const enough =
    target === undefined && a.portionsForSameProfit < a.dailyPortions
      ? ` Untungnya sudah sama seperti sebelumnya walau yang terjual ${a.portionsForSameProfit} dari ${a.dailyPortions} porsi.`
      : '';
  return `${a.name}: **${rupiah(a.suggestedPrice)}**, sekarang ${rupiah(a.currentPrice)}. ${result}.${enough}`;
}

/* ---- One answer per kind of request ---- */

function answer(request: Request, business: Business, use: Use): Answer {
  switch (request.kind) {
    case 'help':
      return [
        'Saya menghitung dari stok, resep, dan harga pemasok yang ada di aplikasi ini. Contoh yang bisa ditanyakan:',
        EXAMPLES,
      ];

    case 'thanks':
      return ['Sama-sama. Kabari kalau stok atau harga berubah, nanti dihitung ulang.'];

    case 'confirm':
      return ['Tekan tombol di kartu supaya masuk ke daftar. Saya tidak bisa menyetujui atau mengirim pesanan sendiri.'];

    case 'unknown':
      return [
        'Saya belum paham maksudnya. Yang bisa saya hitung: stok, belanja, pemasok, harga jual, dan untung. Misalnya:',
        EXAMPLES,
      ];

    case 'brief': {
      const { stock, profit, orders } = use('get_business_overview') as {
        stock: {
          portionsNeeded: number;
          portionsCovered: number;
          portionsCoveredWithWaitingDrafts: number;
          runsOutFirst: string;
          enoughForBreakEven: boolean;
        };
        profit: { breakEvenPortions: number | null };
        orders: { waitingForApproval: number; waitingTotal: number };
      };
      const enough = stock.portionsCovered >= stock.portionsNeeded;
      const { plan } = use('propose_purchase_order') as { plan: PurchasePlan };
      return [
        enough
          ? `Stok cukup untuk semua **${stock.portionsNeeded} porsi** besok.`
          : `Stok sekarang cukup untuk **${stock.portionsCovered} dari ${stock.portionsNeeded} porsi** besok. Yang habis duluan ${stock.runsOutFirst}.`,
        profit.breakEvenPortions !== null &&
          !enough &&
          (stock.enoughForBreakEven
            ? `Itu sudah di atas titik balik modal, ${profit.breakEvenPortions} porsi.`
            : `Balik modal baru di ${profit.breakEvenPortions} porsi, jadi besok rugi kalau tidak belanja dulu.`),
        orders.waitingForApproval > 0 &&
          `Ada ${orders.waitingForApproval} draf pesanan menunggu persetujuan, ${rupiah(orders.waitingTotal)}. Kalau itu datang, stok cukup ${stock.portionsCoveredWithWaitingDrafts} porsi.`,
        plan.orders.length > 0 &&
          `Belanja${orders.waitingForApproval ? ' sisanya' : ' termurah'} ${rupiah(plan.total)} ${plan.orders.length > 1 ? `dari ${plan.orders.length} pemasok` : `di ${plan.orders[0].supplierName}`}, ongkir sudah termasuk.`,
      ];
    }

    case 'plan': {
      const { plan } = use('propose_purchase_order', request.options) as { plan: PurchasePlan };
      const missing = (request.withoutQty ?? []).map(
        (id) => business.ingredients.find((i) => i.id === id)!.name
      );
      const [verdict, ...details] = planSentences(plan, request.options);
      const reached = plan.stallCoveredAfter;
      const day =
        plan.budget !== null && plan.orders.length > 0 && reached > 0 && reached < plan.target
          ? (use('simulate_profit', { portions: reached }) as ProfitSimulation).after
          : null;
      return [
        verdict,
        day &&
          `Kalau ${reached} porsi itu terjual semua, hari itu ${profitWords(day.dailyProfit)}` +
            (day.bepPortions === null ? '.' : `, karena balik modal di ${day.bepPortions} porsi.`),
        ...details,
        missing.length > 0 && `Jumlah ${listNames(missing)} belum disebut, jadi belum dimasukkan.`,
      ];
    }

    case 'stock': {
      const { portions, ingredientIds } = request;
      const coverage = use('check_stock', { portions, ingredientIds }) as Coverage;
      const describe = (i: Coverage['items'][number]) =>
        `${i.name} ${amount(i.stock, i.unit)}, cukup ${i.coversPortions} porsi` +
        (i.shortQty > 0 ? `, kurang ${amount(i.shortQty, i.unit)}` : '');
      if (ingredientIds) return [`Untuk ${coverage.target} porsi:`, bullets(coverage.items.map(describe))];
      return [
        coverage.shortPortions > 0
          ? `Stok cukup untuk **${coverage.covered} dari ${coverage.target} porsi**. Urutan habisnya:`
          : `Stok cukup untuk semua **${coverage.target} porsi**. Urutan habisnya:`,
        bullets(coverage.items.map(describe)),
      ];
    }

    case 'stock_update': {
      const tooMuch = request.changes.flatMap(({ ingredientId, newStock }) => {
        const ing = business.ingredients.find((i) => i.id === ingredientId)!;
        return newStock > ing.maxCapacity
          ? [`Gudang hanya muat ${amount(ing.maxCapacity, ing.unit)} ${ing.name}, jadi ${amount(newStock, ing.unit)} sepertinya salah ketik. Berapa sisa yang benar?`]
          : [];
      });
      if (tooMuch.length) return tooMuch;
      const { changes } = use('propose_stock_update', { changes: request.changes }) as {
        changes: { ingredientId: string; name: string; unit: string; from: number; to: number }[];
      };
      return [
        `${changes.map((c) => `${c.name} ${c.to > 0 ? amount(c.to, c.unit) : 'habis'}`).join(', ')}. Tekan tombol di kartu supaya catatan stok ikut berubah.`,
      ];
    }

    case 'suppliers':
      return request.ingredientIds.flatMap((ingredientId): Answer => {
        const { name, unit, qty, offers } = use('compare_suppliers', {
          ingredientId,
          qty: request.qty,
        }) as SupplierComparison;
        const [best, ...others] = offers;
        return [
          `Untuk ${amount(qty, unit)} ${name}, paling murah **${best.name}** (${best.city}): ${rupiah(best.total)} dengan ongkir, ${rupiah(best.unitPrice)} per ${unit}.`,
          bullets(
            others.map((o) => {
              const difference = o.extraCost < 0 ? `lebih murah ${rupiah(-o.extraCost)}` : `lebih mahal ${rupiah(o.extraCost)}`;
              return `${o.name} ${rupiah(o.total)}, ${difference}${o.availability === 'Terbatas' ? ', stok terbatas' : ''}`;
            })
          ),
        ];
      });

    case 'prices': {
      const { priceChanges } = use('get_business_overview') as {
        priceChanges: { ingredientId: string; name: string; priceBefore: number; priceNow: number; changePct: number }[];
      };
      const wanted = priceChanges
        .filter((c) => !request.ingredientIds || request.ingredientIds.includes(c.ingredientId))
        .sort((a, b) => b.priceNow / b.priceBefore - a.priceNow / a.priceBefore);
      if (!wanted.length) return ['Harganya tidak berubah sejak kemarin.'];
      return [
        'Harga pasar sejak kemarin:',
        bullets(
          wanted.map(
            (c) =>
              `${c.name} ${c.priceNow > c.priceBefore ? 'naik' : 'turun'} dari ${rupiah(c.priceBefore)} ke ${rupiah(c.priceNow)}`
          )
        ),
      ];
    }

    case 'what_if': {
      const { whatIf } = request;
      const simulation = use('simulate_profit', whatIf) as ProfitSimulation;
      if (whatIf.portions) {
        const { plan } = use('propose_purchase_order', { portions: whatIf.portions }) as { plan: PurchasePlan };
        return [
          `Kalau ${whatIf.portions} porsi terjual semua, hari itu **${profitWords(simulation.after.dailyProfit)}**. Hari biasa ${profitWords(simulation.before.dailyProfit)}.`,
          ...planSentences(plan, {}),
        ];
      }

      const dearer = simulation.profitChange < 0 && whatIf.ingredientPrices?.length;
      const rises = dearer
        ? (use('recommend_menu_price', { ingredientPrices: whatIf.ingredientPrices }) as { advice: MenuPriceAdvice[] }).advice
        : [];
      return [
        simulationVerdict(simulation),
        breakEvenSentence(simulation),
        simulation.limits.length > 0 &&
          `Batas harga supaya tidak rugi: ${simulation.limits.map((l) => `${l.name} ${rupiah(l.maxPrice)} per ${l.unit}`).join(', ')}.`,
        rises.length > 0 && 'Supaya untung per porsi tetap sama, harga jualnya perlu jadi:',
        rises.length > 0 &&
          bullets(rises.map((a) => `${a.name} **${rupiah(a.suggestedPrice)}**, sekarang ${rupiah(a.currentPrice)}`)),
        `Yang dihitung: ${simulation.changes.join('; ')}.`,
      ];
    }

    case 'price_advice': {
      const { menuIds, targetMarginPct, ingredientPrices } = request;
      const { advice } = use('recommend_menu_price', { menuIds, targetMarginPct, ingredientPrices }) as {
        advice: MenuPriceAdvice[];
      };
      const rises = advice.filter((a) => a.suggestedPrice > a.currentPrice);
      if (rises.length && !ingredientPrices) {
        use('propose_menu_price', {
          changes: rises.map((a) => ({ menuId: a.menuId, newPrice: a.suggestedPrice })),
        });
      }
      const goal =
        targetMarginPct !== undefined
          ? `Harga jual untuk margin ${percent(targetMarginPct)}:`
          : ingredientPrices
            ? 'Kalau harga bahan naik begitu, harga jual supaya untung per porsi tetap sama:'
            : rises.length
              ? 'Harga bahan naik sejak kemarin. Supaya untung per porsi kembali:'
              : 'Harga jual sekarang masih pas, karena HPP tidak naik.';
      return [goal, bullets(advice.map((a) => adviceSentence(a, targetMarginPct)))];
    }

    case 'price_change': {
      const { changes } = use('propose_menu_price', { changes: request.changes }) as {
        changes: { name: string; to: number; profitFrom: number; profitTo: number }[];
      };
      const simulation = use('simulate_profit', { menuPrices: request.changes }) as ProfitSimulation;
      return [
        ...changes.map((c) => `Di ${rupiah(c.to)}, ${c.name} **${profitWords(c.profitTo)} per porsi**, sekarang ${profitWords(c.profitFrom)}.`),
        `Kalau jumlah pembeli tetap, sehari ${profitWords(simulation.after.dailyProfit)}, dari ${profitWords(simulation.before.dailyProfit)}.`,
      ];
    }

    case 'which_menu':
      return [
        `Menu yang mana yang jadi ${rupiah(request.newPrice)}?`,
        bullets(
          business.province.menus.filter((m) => request.menuIds.includes(m.id)).map((m) => m.name)
        ),
      ];

    case 'profit': {
      const { profit } = use('get_business_overview') as {
        profit: {
          dailyProfit: number;
          portionsPerDay: number;
          breakEvenPortions: number | null;
          fixedCostPerDay: number;
          menus: ProfitSummary['menus'];
        };
      };
      const describe = (m: ProfitSummary['menus'][number]) =>
        `${m.name}: HPP ${rupiah(m.hpp)}, dijual ${rupiah(m.price)}, ${profitWords(m.profitPerPortion)} per porsi (${percent(m.marginPct)})`;
      if (request.menuIds) {
        return [bullets(profit.menus.filter((m) => request.menuIds!.includes(m.menuId)).map(describe))];
      }
      return [
        `Kalau ${profit.portionsPerDay} porsi terjual, sehari **${profitWords(profit.dailyProfit)}** setelah biaya tetap ${rupiah(profit.fixedCostPerDay)}.`,
        profit.breakEvenPortions === null
          ? 'Setiap porsi sekarang rugi, jadi harga jual atau resepnya perlu diubah.'
          : `Balik modal di ${profit.breakEvenPortions} porsi.`,
        bullets(profit.menus.map(describe)),
      ];
    }

    case 'orders': {
      type Listed = { poNumber: string; supplier: string; total: number }[];
      const { waitingForApproval, sent } = use('list_orders') as { waitingForApproval: Listed; sent: Listed };
      const describe = (orders: Listed) => bullets(orders.map((o) => `${o.poNumber} ke ${o.supplier}, ${rupiah(o.total)}`));
      if (!waitingForApproval.length && !sent.length) return ['Belum ada pesanan.'];
      return [
        waitingForApproval.length > 0
          ? `Ada **${waitingForApproval.length} draf menunggu persetujuan**. Setujui dari tab Pesanan supaya terkirim:`
          : 'Tidak ada draf yang menunggu.',
        waitingForApproval.length > 0 && describe(waitingForApproval),
        sent.length > 0 && 'Sudah terkirim ke pemasok:',
        sent.length > 0 && describe(sent),
      ];
    }
  }
}

/** Answers the last line of a conversation. `onResult` receives every tool result used. */
export function* answerLocally(
  business: Business,
  turns: ChatTurn[],
  onResult?: (result: object) => void
): Generator<ChatEvent> {
  const request = turns
    .filter((turn) => turn.role === 'user')
    .reduce<Request | null>((before, turn) => understand(business, turn.text, before), null);

  const labels = new Map(toolDefinitions(business).map((tool) => [tool.name, tool.label]));
  const events: ChatEvent[] = [];
  const use: Use = (tool, args = {}) => {
    const { result, summary, proposal } = runTool(business, tool, args as Record<string, unknown>);
    onResult?.(result);
    events.push({ type: 'step', id: `langkah-${events.length}`, label: labels.get(tool)!, status: 'done', summary });
    if (proposal) events.push({ type: 'proposal', proposal });
    return result;
  };

  const text = answer(request ?? { kind: 'unknown' }, business, use)
    .filter(Boolean)
    .join('\n\n');
  yield* events;
  yield { type: 'text', text };
  yield { type: 'done', engine: 'local', unverified: [] };
}
