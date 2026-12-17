import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  MessageSquareText,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ProactiveAlert, PurchaseOrder } from '../types/stockpilot';
import { formatDecimalID, formatRupiah } from '../utils/calculations';

interface ProactiveAlertModalProps {
  alert: ProactiveAlert | null;
  po: PurchaseOrder | null;
  accentHex: string;
  isDispatching: boolean;
  onDismiss: (poId: string) => void;
  onApproveAndSend: (po: PurchaseOrder) => Promise<string | null>;
  onClose: () => void;
}

export const ProactiveAlertModal: React.FC<ProactiveAlertModalProps> = ({
  alert,
  po,
  accentHex,
  isDispatching,
  onDismiss,
  onApproveAndSend,
  onClose,
}) => {
  const [waConfirmation, setWaConfirmation] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!alert || !po) return null;

  const bepDelta = alert.bepAfter - alert.bepBefore;

  const handleApprove = async () => {
    const preview = await onApproveAndSend(po);
    if (preview) {
      setWaConfirmation(preview);
    }
  };

  const handleCopy = () => {
    if (!waConfirmation) return;
    navigator.clipboard?.writeText(waConfirmation);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proactive-alert-title"
    >
      <div className="w-full max-w-[430px] rounded-3xl border border-[#D4AF37]/30 bg-[#1A1613] shadow-2xl overflow-hidden">
        {!waConfirmation ? (
          <div className="p-5 space-y-4">
            {/* Top Risk Row */}
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 border border-amber-400/30 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{alert.riskBadge}</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup jendela peringatan"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[#A89F91] hover:bg-white/5 hover:text-[#F5EFE6] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Title */}
            <div>
              <p className="text-[11px] text-[#A89F91] mb-1">
                Persetujuan Pemilik Diperlukan · {alert.engineSource}
              </p>
              <h3
                id="proactive-alert-title"
                className="font-serif-display text-lg font-semibold leading-snug text-[#F5EFE6] [text-wrap:balance]"
              >
                {alert.title}
              </h3>
            </div>

            {/* BEP Impact Comparison */}
            <div className="rounded-2xl bg-[#120F0D] border border-white/10 p-3.5">
              <p className="text-[11px] text-[#A89F91] mb-2">
                Dampak Titik Impas (BEP Harian)
              </p>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] text-[#A89F91] block">Sebelum</span>
                  <span className="font-mono-num text-lg font-semibold text-[#D6CEC2]">
                    {alert.bepBefore} Porsi
                  </span>
                </div>
                <ArrowRight className="w-4 h-4 text-[#D4AF37] shrink-0" />
                <div className="text-right">
                  <span className="text-[11px] text-[#A89F91] block">
                    Sesudah ({bepDelta >= 0 ? `+${bepDelta}` : bepDelta} porsi)
                  </span>
                  <span className="font-mono-num text-lg font-semibold text-amber-300">
                    {alert.bepAfter} Porsi
                  </span>
                </div>
              </div>
              <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between text-xs">
                <span className="text-[#A89F91]">Target Omzet Impas</span>
                <span className="font-mono-num font-semibold text-[#F5EFE6]">
                  {formatRupiah(alert.bepRevenueAfter)}
                </span>
              </div>
            </div>

            {/* Agent Reasoning */}
            <p className="text-[13px] leading-relaxed text-[#D8D0C5]">
              {alert.reasoning}
            </p>

            {/* Proposed PO Draft Summary */}
            <div className="rounded-2xl bg-[#231E1A] border border-[#D4AF37]/20 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F5EFE6] truncate">
                  {alert.recommendedSupplier} · {alert.supplierCity}
                </span>
                <span
                  className="text-xs font-mono-num font-semibold shrink-0"
                  style={{ color: accentHex }}
                >
                  Hemat {formatRupiah(alert.savingsAmount)}
                </span>
              </div>
              <div className="space-y-1">
                {po.items.slice(0, 3).map((item) => (
                  <div
                    key={item.ingredientId}
                    className="flex items-center justify-between text-xs text-[#C7BEB0]"
                  >
                    <span className="truncate pr-2">
                      {item.name} ({formatDecimalID(item.qty)} {item.unit})
                    </span>
                    <span className="font-mono-num shrink-0">
                      {formatRupiah(item.subtotal)}
                    </span>
                  </div>
                ))}
                {po.items.length > 3 && (
                  <p className="text-[11px] text-[#A89F91]">
                    +{po.items.length - 3} bahan lainnya termasuk ongkir{' '}
                    {formatRupiah(po.shippingCost)}
                  </p>
                )}
              </div>
              <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs font-semibold">
                <span className="text-[#A89F91]">Total Draf {po.poNumber}</span>
                <span className="font-mono-num text-[#E5C158]">
                  {formatRupiah(po.totalAmount)}
                </span>
              </div>
            </div>

            {/* Human-in-the-loop Actions */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => onDismiss(po.id)}
                disabled={isDispatching}
                className="min-h-[46px] rounded-xl border border-white/15 bg-transparent px-4 py-2.5 text-sm font-medium text-[#D6CEC2] hover:bg-white/5 transition-colors whitespace-nowrap"
              >
                Abaikan
              </button>
              <button
                type="button"
                onClick={handleApprove}
                disabled={isDispatching}
                className="min-h-[46px] rounded-xl px-4 py-2.5 text-sm font-semibold text-[#120F0D] bg-[#D4AF37] hover:bg-[#E5C158] active:scale-[0.98] transition-all flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span>{isDispatching ? 'Mengirim...' : 'Setujui & Kirim PO'}</span>
              </button>
            </div>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#8E8578]">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Agen tidak pernah mengirim pesanan tanpa persetujuan Anda</span>
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 text-emerald-400 text-sm font-semibold">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>PO Terkirim ke Pemasok</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setWaConfirmation(null);
                  onClose();
                }}
                aria-label="Tutup konfirmasi"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[#A89F91] hover:bg-white/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#C7BEB0] leading-relaxed">
              Pesanan <strong className="text-[#F5EFE6]">{po.poNumber}</strong> telah disetujui dan diteruskan melalui simulasi WhatsApp ke{' '}
              <strong className="text-[#F5EFE6]">{po.supplierName}</strong> ({po.supplierPhone}).
            </p>

            <div className="rounded-2xl bg-[#111914] border border-emerald-500/25 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-emerald-300">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <MessageSquareText className="w-3.5 h-3.5" />
                  Pratinjau Pesan WhatsApp
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 text-emerald-200 hover:text-white py-1 px-2 rounded-md bg-emerald-500/15"
                >
                  <Copy className="w-3 h-3" />
                  <span>{copied ? 'Disalin' : 'Salin'}</span>
                </button>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#E2EFE6]">
                {waConfirmation}
              </pre>
            </div>

            <button
              type="button"
              onClick={() => {
                setWaConfirmation(null);
                onClose();
              }}
              className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#120F0D] text-sm font-semibold transition-colors"
            >
              Selesai &amp; Kembali
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
