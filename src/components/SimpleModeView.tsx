import React, { useState } from 'react';
import { SECTORS_DATA, SectorId, SimplePriceAlert } from '../data/sectors';
import { getItemImageUrl } from '../utils/imagehelper';

export default function SimpleModeView() {
  const [activeSector, setActiveSector] = useState<SectorId>('kuliner');
  const [approvedIds, setApprovedIds] = useState<string[]>([]);
  const [ignoredIds, setIgnoredIds] = useState<string[]>([]);

  // Menyimpan daftar barang tambahan yang diinput sendiri oleh user per sektor
  const [customItems, setCustomItems] = useState<Record<SectorId, SimplePriceAlert[]>>({
    kuliner: [],
    kelontong: [],
    kopi: [],
    laundry: [],
  });

  // State untuk form input user
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState('Kebutuhan Toko');
  const [qtyNote, setQtyNote] = useState('');
  const [currentPrice, setCurrentPrice] = useState('');

  const currentSector =
    SECTORS_DATA.find((s) => s.id === activeSector) || SECTORS_DATA[0];

  // Gabungkan barang bawaan + barang yang diinput sendiri oleh user
  const allAlerts = [...customItems[activeSector], ...currentSector.alerts];

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = itemName.trim();
    const parsedPrice = Number(currentPrice) || 25000;
    if (!trimmedName) return;

    const oldEstimatedPrice = Math.round(parsedPrice * 0.9);
    const diffPercent = Math.round(
      ((parsedPrice - oldEstimatedPrice) / oldEstimatedPrice) * 100
    );

    const newItem: SimplePriceAlert = {
      id: `custom-${Date.now()}`,
      itemName: qtyNote.trim() ? `${trimmedName} (${qtyNote.trim()})` : trimmedName,
      category: category.trim() || 'Input Mandiri',
      oldPrice: oldEstimatedPrice,
      newPrice: parsedPrice,
      changePercent: diffPercent,
      aiRecommendation: `AI memantau harga ${trimmedName}. Disarankan cek stok cadangan dan bandingkan dengan agen grosir terdekat sebelum kulakan.`,
      savingsText: 'Potensi hemat s.d. 10%',
    };

    setCustomItems((prev) => ({
      ...prev,
      [activeSector]: [newItem, ...prev[activeSector]],
    }));

    // Reset form
    setItemName('');
    setQtyNote('');
    setCurrentPrice('');
  };

  const handleDeleteCustom = (id: string) => {
    setCustomItems((prev) => ({
      ...prev,
      [activeSector]: prev[activeSector].filter((item) => item.id !== id),
    }));
  };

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
                  ? 'bg-lime text-black font-bold shadow-sm'
                  : 'bg-coal text-white/75 border border-white/10 hover:border-lime/40'
              }`}
            >
              {sector.emoji} {sector.label}
            </button>
          );
        })}
      </div>

      {/* Form Input Kebutuhan Toko oleh User */}
      <form
        onSubmit={handleAddItem}
        className="rounded-2xl border border-lime/30 bg-coal p-4 space-y-3"
      >
        <div>
          <p className="text-xs font-bold text-white">
            + Tambah Kebutuhan {currentSector.label}
          </p>
          <p className="text-[11px] text-white/65">
            Masukkan barang yang dibutuhkan toko agar langsung dipantau AI
          </p>
        </div>

        <div className="space-y-2">
          <input
            type="text"
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="Nama barang (misal: Gas LPG 3kg, Kopi Sachet)"
            className="w-full rounded-xl border border-white/10 bg-black px-3 py-2 text-xs text-white placeholder:text-white/60 focus:outline-none focus:border-lime/60"
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={qtyNote}
              onChange={(e) => setQtyNote(e.target.value)}
              placeholder="Jumlah (misal: 5 tabung)"
              className="rounded-xl border border-white/10 bg-black px-3 py-2 text-xs text-white placeholder:text-white/60 focus:outline-none focus:border-lime/60"
            />
            <input
              type="number"
              min={0}
              value={currentPrice}
              onChange={(e) => setCurrentPrice(e.target.value)}
              placeholder="Harga sekarang (Rp)"
              className="rounded-xl border border-white/10 bg-black px-3 py-2 text-xs text-white placeholder:text-white/60 focus:outline-none focus:border-lime/60"
            />
          </div>
          <div className="flex gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="flex-1 rounded-xl border border-white/10 bg-black px-3 py-2 text-xs text-white focus:outline-none focus:border-lime/60"
            >
              <option value="Kebutuhan Toko">Kebutuhan Toko</option>
              <option value="Bahan Utama">Bahan Utama</option>
              <option value="Sembako">Sembako</option>
              <option value="Operasional">Operasional</option>
            </select>
            <button
              type="submit"
              className="rounded-xl bg-lime px-4 py-2 text-xs font-bold text-black hover:bg-lime/85 transition"
            >
              Tambah
            </button>
          </div>
        </div>
      </form>

      {/* Ringkasan Kenaikan Harga */}
      <div className="rounded-xl bg-lime/10 border border-lime/30 p-3.5">
        <p className="text-[11px] font-semibold text-lime">
          Pantauan Cepat • {currentSector.label}
        </p>
        <p className="text-sm font-bold text-white mt-0.5">
          {allAlerts.length} barang dipantau hari ini
        </p>
      </div>

      {/* Daftar Kartu Kenaikan Harga + Solusi AI */}
      <div className="space-y-3">
        {allAlerts.map((alert) => {
          const isCustom = alert.id.startsWith('custom-');
          const isApproved = approvedIds.includes(alert.id);
          const isIgnored = ignoredIds.includes(alert.id);
          const diff = alert.newPrice - alert.oldPrice;

          return (
            <div
              key={alert.id}
              className={`rounded-2xl border bg-coal p-4 shadow-sm transition ${
                isIgnored ? 'opacity-50 border-white/5' : 'border-white/10'
              }`}
            >
          {/* Bagian 1: Info Kenaikan Harga */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <img
                    src={getItemImageUrl(alert.itemName)}
                    alt={alert.itemName}
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.src =
                        'https://placehold.co/400x300/1B1714/D4AF37?text=Stok';
                    }}
                    className="h-12 w-12 rounded-xl object-cover border border-white/10 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-block rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-medium text-[#D6CEC2]">
                        {alert.category}
                      </span>
                      {isCustom && (
                        <span className="inline-block rounded-md bg-[#D4AF37]/20 px-2 py-0.5 text-[10px] font-semibold text-[#E5C158]">
                          Input Kamu
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-[#F5EFE6] mt-1 truncate">
                      {alert.itemName}
                    </h3>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="rounded-full bg-rose-500/20 border border-rose-400/30 px-2.5 py-0.5 text-xs font-bold text-rose-300">
                    +{alert.changePercent}%
                  </span>
                  {isCustom && (
                    <button
                      type="button"
                      onClick={() => handleDeleteCustom(alert.id)}
                      className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-[#A89F91] hover:text-rose-300"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-2 flex items-baseline gap-2 text-xs">
                <span className="text-white/60 line-through">
                  Rp{alert.oldPrice.toLocaleString('id-ID')}
                </span>
                <span className="font-bold text-rose-300">
                  Rp{alert.newPrice.toLocaleString('id-ID')}
                </span>
                <span className="text-[11px] text-white/65">
                  (+Rp{diff.toLocaleString('id-ID')})
                </span>
              </div>

              {/* Bagian 2: Rekomendasi Solusi AI */}
              <div className="mt-3 rounded-xl bg-mint/10 border border-mint/25 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-mint">
                  Rekomendasi Solusi AI
                </p>
                <p className="text-xs text-white mt-1 leading-relaxed">
                  {alert.aiRecommendation}
                </p>
                <p className="text-[11px] font-semibold text-emerald-300 mt-1.5">
                  Potensi: {alert.savingsText}
                </p>
              </div>

              {/* Tombol Aksi */}
              {isApproved ? (
                <div className="mt-3 rounded-xl bg-mint/15 py-2 text-center text-xs font-bold text-mint">
                  ✓ Solusi AI disetujui
                </div>
              ) : isIgnored ? (
                <div className="mt-3 rounded-xl bg-white/5 py-2 text-center text-xs font-medium text-white/65">
                  Diabaikan
                </div>
              ) : (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleIgnore(alert.id)}
                    className="flex-1 rounded-xl border border-white/15 py-2 text-xs font-semibold text-white/75 hover:bg-white/5"
                  >
                    Abaikan
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApprove(alert.id)}
                    className="flex-1 rounded-xl bg-lime py-2 text-xs font-semibold text-black hover:bg-lime/85"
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