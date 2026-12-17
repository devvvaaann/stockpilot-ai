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
                  ? 'bg-[#D4AF37] text-[#120F0D]'
                  : 'bg-[#1D1916] text-[#C7BEB0] border border-white/10 hover:text-[#F5EFE6]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#1B1714] p-7 text-center space-y-2">
          <p className="text-sm font-medium text-[#F5EFE6]">
            Belum ada pesanan pada kategori ini
          </p>
          <p className="text-xs text-[#A89F91]">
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
                    ? 'bg-[#211C16] border-[#D4AF37]/40'
                    : 'bg-[#1B1714] border-white/10'
                }`}
              >
                {/* Header Row */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono-num font-semibold text-[#E5C158]">
                        {po.poNumber}
                      </span>
                      <span aria-hidden="true" className="text-white/25">
                        ·
                      </span>
                      <span className="text-[#A89F91]">{po.createdAt}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-[#F5EFE6] mt-0.5 truncate">
                      {po.supplierName}
                    </h3>
                    <p className="text-[11px] text-[#A89F91]">
                      {po.supplierCity} · {po.triggerTitle}
                    </p>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold shrink-0 ${
                      isPending
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-400/30'
                        : 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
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
                <div className="rounded-xl bg-[#13100D] border border-white/10 p-3 space-y-1.5">
                  {po.items.map((it) => (
                    <div
                      key={it.ingredientId}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="text-[#D6CEC2] truncate pr-2">
                        {it.name} ·{' '}
                        <span className="font-mono-num text-[#A89F91]">
                          {formatDecimalID(it.qty)} {it.unit} ×{' '}
                          {formatRupiah(it.unitPrice)}
                        </span>
                      </span>
                      <span className="font-mono-num font-medium text-[#F5EFE6] shrink-0">
                        {formatRupiah(it.subtotal)}
                      </span>
                    </div>
                  ))}
                  <div className="pt-1.5 border-t border-white/10 flex items-center justify-between text-[11px] text-[#A89F91]">
                    <span>Ongkos Kirim</span>
                    <span className="font-mono-num">
                      {formatRupiah(po.shippingCost)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-semibold pt-0.5">
                    <span className="text-[#F5EFE6]">Total PO</span>
                    <span className="font-mono-num text-[#E5C158]">
                      {formatRupiah(po.totalAmount)}
                    </span>
                  </div>
                </div>

                {/* Reasoning & Savings */}
                <div className="flex items-center justify-between text-[11px] text-[#C7BEB0]">
                  <span>
                    BEP: <strong className="font-mono-num">{po.bepBefore}</strong> →{' '}
                    <strong className="font-mono-num">{po.bepAfter}</strong> porsi
                  </span>
                  <span className="font-mono-num font-semibold text-emerald-400">
                    Hemat {formatRupiah(po.savingsAmount)}
                  </span>
                </div>

                {/* Action Buttons */}
                {isPending && (
                  <div className="grid grid-cols-[auto_1fr] gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onDismissPO(po.id)}
                      disabled={isBusy}
                      aria-label={`Abaikan ${po.poNumber}`}
                      className="min-h-[42px] px-3.5 rounded-xl border border-white/15 text-xs font-medium text-[#C7BEB0] hover:bg-white/5 inline-flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Abaikan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onApprovePO(po)}
                      disabled={isBusy}
                      className="min-h-[42px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#120F0D] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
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
                      className="min-h-[38px] w-full rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-300 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-emerald-500/15"
                    >
                      <MessageSquareText className="w-3.5 h-3.5" />
                      <span>
                        {showWa
                          ? 'Sembunyikan Bukti WhatsApp'
                          : `Lihat Bukti Pengiriman (${po.dispatchedAt ?? 'Terkirim'})`}
                      </span>
                    </button>
                    {showWa && (
                      <pre className="rounded-xl bg-[#101813] border border-emerald-500/20 p-3 text-[11px] leading-relaxed text-[#D9EAE0] whitespace-pre-wrap font-sans">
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
