import React, { useState } from 'react';
import { SECTORS_DATA, SectorId } from '../data/sectors';

export default function SimpleModeView() {
  const [activeSector, setActiveSector] = useState<SectorId>('kuliner');
  const [approvedIds, setApprovedIds] = useState<string[]>([]);
  const [ignoredIds, setIgnoredIds] = useState<string[]>([]);

  const currentSector =
    SECTORS_DATA.find((s) => s.id === activeSector) || SECTORS_DATA[0];

  const handleApprove = (id: string) => {
    setApprovedIds((prev) => [...prev, id]);
    setIgnoredIds((prev) => prev.filter((item) => item !== id));
  };

  const handleIgnore = (id: string) => {
    setIgnoredIds((prev) => [...prev, id]);
    setApprovedIds((prev) => prev.filter((item) => item !== id));
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Pemilih Sektor UMKM */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {SECTORS_DATA.map((sector) => {
          const isActive = sector.id === activeSector;
          return (
            <button
              key={sector.id}
              type="button"
              onClick={() => setActiveSector(sector.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                isActive
                  ? 'bg-lime text-black shadow-sm'
                  : 'bg-white text-black/80 border border-black/10 hover:bg-black/5'
              }`}
            >
              {sector.emoji} {sector.label}
            </button>
          );
        })}
      </div>

      {/* Ringkasan Kenaikan Harga */}
      <div className="rounded-xl bg-lime p-3.5">
        <p className="text-xs font-semibold text-black">
          Pantauan Cepat • {currentSector.label}
        </p>
        <p className="text-sm font-bold text-coal mt-0.5">
          {currentSector.alerts.length} barang mengalami kenaikan harga hari ini
        </p>
      </div>

      {/* Daftar Kartu Kenaikan Harga + Solusi AI */}
      <div className="space-y-3">
        {currentSector.alerts.map((alert) => {
          const isApproved = approvedIds.includes(alert.id);
          const isIgnored = ignoredIds.includes(alert.id);
          const diff = alert.newPrice - alert.oldPrice;

          return (
            <div
              key={alert.id}
              className={`rounded-2xl border bg-white p-4 shadow-sm transition ${
                isIgnored ? 'opacity-50 border-black/10' : 'border-black/10'
              }`}
            >
              {/* Bagian 1: Info Kenaikan Harga */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block rounded-md bg-black/5 px-2 py-0.5 text-[11px] font-medium text-black/70">
                    {alert.category}
                  </span>
                  <h3 className="text-base font-bold text-coal mt-1">
                    {alert.itemName}
                  </h3>
                </div>
                <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-700">
                  +{alert.changePercent}%
                </span>
              </div>

              <div className="mt-2 flex items-baseline gap-2 text-sm">
                <span className="text-black/60 line-through">
                  Rp{alert.oldPrice.toLocaleString('id-ID')}
                </span>
                <span className="font-bold text-red-600">
                  Rp{alert.newPrice.toLocaleString('id-ID')}
                </span>
                <span className="text-xs text-black/60">
                  (+Rp{diff.toLocaleString('id-ID')})
                </span>
              </div>

              {/* Bagian 2: Rekomendasi Solusi AI */}
              <div className="mt-3 rounded-xl bg-mint/10 border border-mint/40 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-coal">
                  Rekomendasi Solusi AI
                </p>
                <p className="text-sm text-coal mt-1 leading-relaxed">
                  {alert.aiRecommendation}
                </p>
                <p className="text-xs font-semibold text-emerald-700 mt-1.5">
                  Potensi: {alert.savingsText}
                </p>
              </div>

              {/* Tombol Aksi */}
              {isApproved ? (
                <div className="mt-3 rounded-lg bg-mint/15 py-2 text-center text-xs font-bold text-coal">
                  ✓ Solusi AI disetujui
                </div>
              ) : isIgnored ? (
                <div className="mt-3 rounded-lg bg-black/5 py-2 text-center text-xs font-medium text-black/60">
                  Diabaikan
                </div>
              ) : (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleIgnore(alert.id)}
                    className="flex-1 rounded-xl border border-black/10 py-2 text-xs font-semibold text-black/70 hover:bg-black/5"
                  >
                    Abaikan
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApprove(alert.id)}
                    className="flex-1 rounded-xl bg-lime py-2 text-xs font-semibold text-black hover:bg-lime/80"
                  >
                    Setujui Solusi
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}