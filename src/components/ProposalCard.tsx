import React from 'react';
import { Check } from 'lucide-react';
import type { Business } from '../ai/business';
import { tomorrowPortions } from '../ai/coverage';
import { profitOf } from '../ai/profit';
import {
  isOutdated,
  type MenuPriceProposal,
  type OrdersProposal,
  type Proposal,
  type StockProposal,
} from '../ai/proposals';
import { amount, profitWords, rupiah } from '../ai/wording';
import { PortionLine } from './PortionRuler';

const Row: React.FC<{ label: React.ReactNode; value: string; strong?: boolean }> = ({
  label,
  value,
  strong,
}) => (
  <div
    className={`flex items-baseline justify-between gap-3 text-[13px] ${
      strong ? 'font-semibold text-white' : 'text-white/85'
    }`}
  >
    <span className="min-w-0">{label}</span>
    <span className="shrink-0 tabular-nums">{value}</span>
  </div>
);

const OrdersDetails: React.FC<{ proposal: OrdersProposal; business: Business }> = ({
  proposal,
  business,
}) => {
  const { orders, target, coveredBefore, coveredAfter, countsDrafts, total } = proposal;
  return (
    <>
      <div>
        <PortionLine
          before={coveredBefore}
          after={coveredAfter}
          target={target}
          targetName={target === tomorrowPortions(business.ingredients) ? 'Besok' : 'Target'}
          breakEven={profitOf(business).bepPortions}
        />
        {countsDrafts && (
          <p className="pt-1 text-xs text-white/65">Draf yang menunggu sudah ikut dihitung.</p>
        )}
      </div>
      {orders.map((order) => (
        <div key={order.supplierId} className="space-y-1.5">
          <h3 className="text-sm font-semibold text-white">
            {order.supplierName}{' '}
            <span className="font-normal text-white/65">{order.supplierCity}</span>
          </h3>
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
      <div className="border-t border-white/15 pt-3 text-[15px]">
        <div className="flex items-baseline justify-between font-semibold text-white">
          <span>Total</span>
          <span className="tabular-nums">{rupiah(total)}</span>
        </div>
      </div>
    </>
  );
};

const StockDetails: React.FC<{ proposal: StockProposal }> = ({ proposal }) => (
  <div className="space-y-1.5">
    {proposal.changes.map((change) => (
      <Row
        key={change.ingredientId}
        label={change.name}
        value={`${amount(change.from, change.unit)} jadi ${amount(change.to, change.unit)}`}
      />
    ))}
  </div>
);

const PriceDetails: React.FC<{ proposal: MenuPriceProposal }> = ({ proposal }) => (
  <div className="space-y-2.5">
    {proposal.changes.map((change) => (
      <div key={change.menuId}>
        <p className="text-sm font-semibold text-white">{change.name}</p>
        <Row label="Harga jual" value={`${rupiah(change.from)} jadi ${rupiah(change.to)}`} />
        <Row label="Per porsi" value={`${profitWords(change.profitFrom)} jadi ${profitWords(change.profitTo)}`} />
      </div>
    ))}
  </div>
);

const WORDS = {
  orders: {
    button: 'Masukkan ke Pesanan',
    note: 'Masuk sebagai draf. Belum ada yang dikirim ke pemasok.',
    done: 'Sudah jadi draf di Pesanan',
  },
  stock: {
    button: 'Simpan stok',
    note: 'Catatan stok baru berubah setelah tombol ini ditekan.',
    done: 'Stok sudah disimpan',
  },
  menu_price: {
    button: 'Pakai harga ini',
    note: 'Harga di menu baru berubah setelah tombol ini ditekan.',
    done: 'Harga baru sudah dipakai',
  },
} as const;

interface ProposalCardProps {
  proposal: Proposal;
  business: Business;
  isUsed: boolean;
  isBusy: boolean;
  onAccept: (proposal: Proposal) => void;
  onRecalculate: () => void;
  onOpenOrders: () => void;
}

/** Something the assistant suggests. Only the owner's tap on the button makes it happen. */
export const ProposalCard: React.FC<ProposalCardProps> = ({
  proposal,
  business,
  isUsed,
  isBusy,
  onAccept,
  onRecalculate,
  onOpenOrders,
}) => {
  const words = WORDS[proposal.kind];
  const outdated = !isUsed && isOutdated(proposal, business);
  const replaced =
    proposal.kind === 'orders'
      ? business.orders.filter((order) => proposal.replaces.includes(order.id)).map((order) => order.poNumber)
      : [];

  return (
    <div
      className={`space-y-4 rounded-2xl border bg-coal p-4 ${
        isUsed || outdated ? 'border-white/10' : 'border-lime/40'
      }`}
    >
      {proposal.kind === 'orders' && <OrdersDetails proposal={proposal} business={business} />}
      {proposal.kind === 'stock' && <StockDetails proposal={proposal} />}
      {proposal.kind === 'menu_price' && <PriceDetails proposal={proposal} />}

      {isUsed ? (
        <div className="flex min-h-[44px] items-center justify-between gap-3">
          <p className="inline-flex items-center gap-1.5 text-[13px] font-medium text-mint">
            <Check aria-hidden="true" className="h-4 w-4" />
            {words.done}
          </p>
          {proposal.kind === 'orders' && (
            <button
              type="button"
              onClick={onOpenOrders}
              className="min-h-[44px] rounded-xl border border-white/25 px-4 text-[13px] font-semibold text-white hover:bg-white/5"
            >
              Buka Pesanan
            </button>
          )}
        </div>
      ) : outdated ? (
        <div className="flex min-h-[44px] items-center justify-between gap-3">
          <p className="text-[13px] text-white/75">Datanya sudah berubah sejak kartu ini dibuat.</p>
          <button
            type="button"
            disabled={isBusy}
            onClick={onRecalculate}
            className="min-h-[44px] shrink-0 rounded-xl border border-white/25 px-4 text-[13px] font-semibold text-white hover:bg-white/5 disabled:opacity-60"
          >
            Hitung ulang
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => onAccept(proposal)}
            className="min-h-[48px] w-full rounded-xl bg-lime text-[15px] font-semibold text-black transition-colors hover:bg-lime/85"
          >
            {words.button}
          </button>
          <p className="text-xs text-white/65">
            {replaced.length > 0 && `Menggantikan draf ${replaced.join(', ')}. `}
            {words.note}
          </p>
        </div>
      )}
    </div>
  );
};
