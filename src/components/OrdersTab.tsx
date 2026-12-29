import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MessageSquareText,
  Send,
  Trash2,
} from 'lucide-react';
import { PurchaseOrder } from '../types/stockpilot';
import { formatDecimalID, formatRupiah } from '../utils/calculations';
import { SectionOrnamentTitle } from './RegionalMotif';

interface OrdersTabProps {
  orders: PurchaseOrder[];
  accentHex: string;
  isDispatchingId: string | null;
  onApprovePO: (po: PurchaseOrder) => void;
  onDismissPO: (poId: string) => void;
}

export const OrdersTab: React.FC<OrdersTabProps> = ({
  orders,
  accentHex,
  isDispatchingId,
  onApprovePO,
  onDismissPO,
}) => {
  const [statusFilter, setStatusFilter] = useState<
    'Semua' | 'Menunggu Persetujuan' | 'Terkirim ke Pemasok'
  >('Semua');
  const [expandedWaId, setExpandedWaId] = useState<string | null>(null);

  const pendingCount = orders.filter(
    (o) => o.status === 'Menunggu Persetujuan'
  ).length;
  const sentCount = orders.filter(
    (o) => o.status === 'Terkirim ke Pemasok'
  ).length;

  const filteredOrders = orders.filter((o) => {
    if (statusFilter === 'Semua') return o.status !== 'Diabaikan';
    return o.status === statusFilter;
  });

  return (
    <div className="space-y-4">
      <SectionOrnamentTitle
        title="Daftar Pesanan Pembelian (PO)"
        accentHex={accentHex}
      />

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {(
          [
            { key: 'Semua', label: `Semua (${pendingCount + sentCount})` },
            {
              key: 'Menunggu Persetujuan',
              label: `Menunggu (${pendingCount})`,
            },
            {
              key: 'Terkirim ke Pemasok',
              label: `Terkirim (${sentCount})`,
            },
          ] as const
        ).map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-lime text-black'
                  : 'bg-coal text-white/75 border border-white/10 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-coal p-7 text-center space-y-2">
          <p className="text-sm font-medium text-white">
            Belum ada pesanan pada kategori ini
          </p>
          <p className="text-xs text-white/65">
            Tambahkan bahan baku dari Beranda atau jalankan simulasi di tab Simulasi untuk membuat draf PO otomatis.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((po) => {
            const isPending = po.status === 'Menunggu Persetujuan';
            const isSent = po.status === 'Terkirim ke Pemasok';
            const isBusy = isDispatchingId === po.id;
            const showWa = expandedWaId === po.id;

            return (
              <article
                key={po.id}
                className={`rounded-2xl border p-4 space-y-3 ${
                  isPending
                    ? 'bg-coal border-lime/40'
                    : 'bg-coal border-white/10'
                }`}
              >
                {/* Header Row */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono-num font-semibold text-white">
                        {po.poNumber}
                      </span>
                      <span aria-hidden="true" className="text-white/25">
                        ·
                      </span>
                      <span className="text-white/65">{po.createdAt}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-white mt-0.5 truncate">
                      {po.supplierName}
                    </h3>
                    <p className="text-[11px] text-white/65">
                      {po.supplierCity} · {po.triggerTitle}
                    </p>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold shrink-0 ${
                      isPending
                        ? 'bg-lime/15 text-lime border border-lime/30'
                        : 'bg-mint/15 text-mint border border-mint/30'
                    }`}
                  >
                    {isPending ? (
                      <Clock className="w-3 h-3" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3" />
                    )}
                    <span>{po.status}</span>
                  </span>
                </div>

                {/* Items List */}
                <div className="rounded-xl bg-black border border-white/10 p-3 space-y-1.5">
                  {po.items.map((it) => (
                    <div
                      key={it.ingredientId}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="text-white/85 truncate pr-2">
                        {it.name} ·{' '}
                        <span className="font-mono-num text-white/65">
                          {formatDecimalID(it.qty)} {it.unit} ×{' '}
                          {formatRupiah(it.unitPrice)}
                        </span>
                      </span>
                      <span className="font-mono-num font-medium text-white shrink-0">
                        {formatRupiah(it.subtotal)}
                      </span>
                    </div>
                  ))}
                  <div className="pt-1.5 border-t border-white/10 flex items-center justify-between text-[11px] text-white/65">
                    <span>Ongkos Kirim</span>
                    <span className="font-mono-num">
                      {formatRupiah(po.shippingCost)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-semibold pt-0.5">
                    <span className="text-white">Total PO</span>
                    <span className="font-mono-num text-white">
                      {formatRupiah(po.totalAmount)}
                    </span>
                  </div>
                </div>

                {/* Reasoning & Savings */}
                <div className="flex items-center justify-between text-[11px] text-white/75">
                  <span>
                    BEP: <strong className="font-mono-num">{po.bepBefore}</strong> →{' '}
                    <strong className="font-mono-num">{po.bepAfter}</strong> porsi
                  </span>
                  {po.savingsAmount > 0 && (
                    <span className="font-mono-num font-semibold text-emerald-400">
                      Hemat {formatRupiah(po.savingsAmount)}
                    </span>
                  )}
                </div>

                {/* Action Buttons */}
                {isPending && (
                  <div className="grid grid-cols-[auto_1fr] gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onDismissPO(po.id)}
                      disabled={isBusy}
                      aria-label={`Abaikan ${po.poNumber}`}
                      className="min-h-[42px] px-3.5 rounded-xl border border-white/15 text-xs font-medium text-white/75 hover:bg-white/5 inline-flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Abaikan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onApprovePO(po)}
                      disabled={isBusy}
                      className="min-h-[42px] px-4 rounded-xl bg-lime hover:bg-lime/85 text-black text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {isBusy ? 'Mengirim ke Pemasok...' : 'Setujui & Kirim PO'}
                      </span>
                    </button>
                  </div>
                )}

                {isSent && po.whatsappPreview && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedWaId(showWa ? null : po.id)
                      }
                      className="min-h-[38px] w-full rounded-xl border border-mint/25 bg-mint/10 text-mint text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-mint/15"
                    >
                      <MessageSquareText className="w-3.5 h-3.5" />
                      <span>
                        {showWa
                          ? 'Sembunyikan Bukti WhatsApp'
                          : `Lihat Bukti Pengiriman (${po.dispatchedAt ?? 'Terkirim'})`}
                      </span>
                    </button>
                    {showWa && (
                      <pre className="rounded-xl bg-black border border-mint/20 p-3 text-[11px] leading-relaxed text-white/90 whitespace-pre-wrap font-sans">
                        {po.whatsappPreview}
                      </pre>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
