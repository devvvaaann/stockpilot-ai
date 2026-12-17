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
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {sector.emoji} {sector.label}
            </button>
          );
        })}
      </div>

      {/* Ringkasan Kenaikan Harga */}
      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5">
        <p className="text-xs font-semibold text-amber-800">
          Pantauan Cepat • {currentSector.label}
        </p>
        <p className="text-sm font-bold text-slate-900 mt-0.5">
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
                isIgnored ? 'opacity-50 border-slate-200' : 'border-slate-200'
              }`}
            >
              {/* Bagian 1: Info Kenaikan Harga */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    {alert.category}
                  </span>
                  <h3 className="text-base font-bold text-slate-900 mt-1">
                    {alert.itemName}
                  </h3>
                </div>
                <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-700">
                  +{alert.changePercent}%
                </span>
              </div>

              <div className="mt-2 flex items-baseline gap-2 text-sm">
                <span className="text-slate-400 line-through">
                  Rp{alert.oldPrice.toLocaleString('id-ID')}
                </span>
                <span className="font-bold text-red-600">
                  Rp{alert.newPrice.toLocaleString('id-ID')}
                </span>
                <span className="text-xs text-slate-500">
                  (+Rp{diff.toLocaleString('id-ID')})
                </span>
              </div>

              {/* Bagian 2: Rekomendasi Solusi AI */}
              <div className="mt-3 rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                  Rekomendasi Solusi AI
                </p>
                <p className="text-sm text-slate-800 mt-1 leading-relaxed">
                  {alert.aiRecommendation}
                </p>
                <p className="text-xs font-semibold text-emerald-700 mt-1.5">
                  Potensi: {alert.savingsText}
                </p>
              </div>

              {/* Tombol Aksi */}
              {isApproved ? (
                <div className="mt-3 rounded-lg bg-emerald-600/10 py-2 text-center text-xs font-bold text-emerald-700">
                  ✓ Solusi AI disetujui
                </div>
              ) : isIgnored ? (
                <div className="mt-3 rounded-lg bg-slate-100 py-2 text-center text-xs font-medium text-slate-500">
                  Diabaikan
                </div>
              ) : (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleIgnore(alert.id)}
                    className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Abaikan
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApprove(alert.id)}
                    className="flex-1 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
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