import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Business } from '../ai/business';
import { ordersProposal, type Proposal } from '../ai/proposals';
import { planPurchase, type BudgetCurve, type PlanOrder, type PurchasePlan } from '../ai/purchasePlan';
import { shoppingTitle } from '../ai/suggestions';
import { amount, rupiah } from '../ai/wording';
import { BudgetGraph } from './BudgetGraph';
import { ActionButton, SuggestionHead } from './SuggestionParts';

const NOTE = 'text-[13px] leading-relaxed text-white/80';

const Row: React.FC<{ label: React.ReactNode; value: string }> = ({ label, value }) => (
  <div className="flex items-baseline justify-between gap-3 text-[13px] text-white/85">
    <span className="min-w-0">{label}</span>
    <span className="shrink-0 tabular-nums">{value}</span>
  </div>
);

/** What gets bought where. Closed at first: the drafts show the same once they are made. */
export const ShoppingList: React.FC<{ orders: PlanOrder[]; total: number }> = ({ orders, total }) => (
  <details className="group">
    <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 text-[13px] font-semibold text-white [&::-webkit-details-marker]:hidden">
      {orders.length > 1 ? `Lihat belanjaan dari ${orders.length} pemasok` : `Lihat belanjaan dari ${orders[0].supplierName}`}
      <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-white/65 transition-transform group-open:rotate-180" />
    </summary>
    <div className="space-y-4 pb-1 pt-2">
      {orders.map((order) => (
        <div key={order.supplierId} className="space-y-1.5">
          <h4 className="text-sm font-semibold text-white">
            {order.supplierName} <span className="font-normal text-white/65">{order.supplierCity}</span>
          </h4>
          {order.lines.map((line) => (
            <Row
              key={line.ingredientId}
              label={
                <>
                  {line.name}{' '}
                  <span className="whitespace-nowrap text-white/65">
                    {amount(line.qty, line.unit)} × {rupiah(line.unitPrice)}
                  </span>
                </>
              }
              value={rupiah(line.subtotal)}
            />
          ))}
          <Row label="Ongkir" value={rupiah(order.shippingCost)} />
        </div>
      ))}
      <div className="flex items-baseline justify-between border-t border-white/15 pt-3 text-[15px] font-semibold text-white">
        <span>Total</span>
        <span className="tabular-nums">{rupiah(total)}</span>
      </div>
    </div>
  </details>
);

/** Says that the goods do not fit in the storeroom, naming the one that fits least. */
function storeroomNote(overCapacity: PurchasePlan['overCapacity']): string | null {
  if (!overCapacity.length) return null;
  const [{ name, after, capacity, unit }] = [...overCapacity].sort(
    (a, b) => b.after / b.capacity - a.after / a.capacity
  );
  const fits = `cuma muat ${amount(capacity, unit)}, belanja ini membuatnya jadi ${amount(after, unit)}`;
  return overCapacity.length > 1
    ? `Tempat simpan ${overCapacity.length} bahan tidak cukup. ${name} ${fits}.`
    : `Tempat simpan ${name} ${fits}.`;
}

interface BuySectionProps {
  business: Business;
  curve: BudgetCurve;
  reason: string;
  isMain: boolean;
  onAccept: (proposal: Proposal) => void;
}

/** How much to spend tomorrow: the owner moves the amount, the heading and the graph follow. */
export const BuySection: React.FC<BuySectionProps> = ({ business, curve, reason, isMain, onAccept }) => {
  /** Null: enough for every portion, also when their number changes. */
  const [picked, setPicked] = useState<number | null>(null);
  const budget = Math.min(picked ?? curve.everything, curve.withSpare);
  const plan = useMemo(() => planPurchase(business, { budget }), [business, budget]);
  const proposal = ordersProposal(business, plan);

  const spare = plan.total - curve.everything;
  const storeroom = storeroomNote(plan.overCapacity);
  const replaced = business.orders
    .filter((order) => plan.replacedDrafts.orderIds.includes(order.id))
    .map((order) => order.poNumber);

  return (
    <>
      <SuggestionHead title={shoppingTitle(plan.total, plan.stallCoveredAfter)} reason={reason} />
      <BudgetGraph
        curve={curve}
        target={plan.target}
        budget={budget}
        plan={plan}
        onChange={(next) => setPicked(next === curve.everything ? null : next)}
      />
      {spare > 0 && <p className={NOTE}>{rupiah(spare)} dari itu untuk stok cadangan.</p>}
      {storeroom && <p className={NOTE}>{storeroom}</p>}
      {proposal ? (
        <div>
          <ActionButton isMain={isMain} onClick={() => onAccept(proposal)}>
            Masukkan ke Pesanan
          </ActionButton>
          <p className="pt-2 text-xs text-white/65">
            {replaced.length > 0 && `Menggantikan draf ${replaced.join(', ')}. `}
            Masuk sebagai draf. Belum ada yang dikirim ke pemasok.
          </p>
          <div className="pt-1">
            <ShoppingList orders={plan.orders} total={plan.total} />
          </div>
        </div>
      ) : (
        <p className={NOTE}>Paling sedikit {rupiah(plan.smallestUsefulBudget)} untuk menambah satu porsi.</p>
      )}
    </>
  );
};
