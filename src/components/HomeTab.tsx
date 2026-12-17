import React, { useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  MapPin,
  Search,
  ShoppingCart,
  Store,
  X,
} from 'lucide-react';
import {
  FilterCategory,
  Ingredient,
  ProvinceConfig,
  PurchaseOrder,
  Supplier,
} from '../types/stockpilot';
import {
  calculateProcurementQty,
  DynamicBEPResult,
  formatDecimalID,
  formatRupiah,
} from '../utils/calculations';
import { RegionalMotif, SectionOrnamentTitle } from './RegionalMotif';
import SimpleModeView from './SimpleModeView';

interface HomeTabProps {
  province: ProvinceConfig;
  ingredients: Ingredient[];
  bepResult: DynamicBEPResult;
  pendingPOs: PurchaseOrder[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeFilter: FilterCategory;
  onFilterChange: (f: FilterCategory) => void;
  onAddIngredientToDraft: (ingredient: Ingredient) => void;
  onOpenOrderTab: () => void;
  onOpenAlertForPO: (po: PurchaseOrder) => void;
  recentlyAddedId: string | null;
}

const IngredientCardImage: React.FC<{
  src: string;
  alt: string;
}> = ({ src, alt }) => {
  const [hasError, setHasError] = useState(false);

  if (hasError) {
    return (
      <div className="h-full w-full bg-gradient-to-br from-[#2B241E] to-[#171310] flex flex-col items-center justify-center p-3 text-center">
        <Store className="w-6 h-6 text-[#D4AF37]/70 mb-1" />
        <span className="text-[11px] text-[#C7BEB0]">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  );
};

export const HomeTab: React.FC<HomeTabProps> = ({
  province,
  ingredients,
  bepResult,
  pendingPOs,
  searchQuery,
  onSearchChange,
  activeFilter,
  onFilterChange,
  onAddIngredientToDraft,
  onOpenOrderTab,
  onOpenAlertForPO,
  recentlyAddedId,
}) => {
  const [viewMode, setViewMode] = useState<'simpel' | 'detail'>('simpel');
  const [ingredientInput, setIngredientInput] = useState('');
  const [qtyInput, setQtyInput] = useState('');

  const handleSubmitRequirement = () => {
    const trimmedName = ingredientInput.trim();
    const parsedQty = Number(qtyInput);
    if (!trimmedName || Number.isNaN(parsedQty) || parsedQty <= 0) return;
    // TODO: sambungkan ke state/props kebutuhan bahan di App.tsx & InventoryTab.tsx
    setIngredientInput('');
    setQtyInput('');
  };

  const supplierMap = new Map<string, Supplier>(
    province.suppliers.map((s) => [s.id, s])
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredIngredients = ingredients.filter((ing) => {
    const supplier = supplierMap.get(ing.bestSupplierId);
    const matchesSearch =
      !normalizedQuery ||
      ing.name.toLowerCase().includes(normalizedQuery) ||
      ing.localAlias.toLowerCase().includes(normalizedQuery) ||
      (supplier?.name.toLowerCase().includes(normalizedQuery) ?? false) ||
      (supplier?.city.toLowerCase().includes(normalizedQuery) ?? false);

    if (!matchesSearch) return false;

    if (activeFilter === 'Stok Kritis') {
      return ing.currentStock <= ing.safetyStock * 1.35;
    }
    if (activeFilter === 'Harga Pasar') {
      return ing.priceChangePct >= 2 || ing.priceChangePct <= -1;
    }
    if (activeFilter === 'Pemasok Terbaik') {
      return Boolean(supplier);
    }
    return true;
  });

  const filteredMenus = bepResult.menuDetails.filter((detail) => {
    if (!normalizedQuery) return true;
    return (
      detail.menu.name.toLowerCase().includes(normalizedQuery) ||
      detail.menu.localTag.toLowerCase().includes(normalizedQuery)
    );
  });

  const marginUp = bepResult.marginDeltaPct >= 0;

  return (
    <div className="space-y-4">
      {/* Toggle 2 Mode: Simpel & Detail */}
      <div className="flex rounded-xl bg-[#1A1613] border border-white/10 p-1">
        <button
          type="button"
          onClick={() => setViewMode('simpel')}
          className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
            viewMode === 'simpel'
              ? 'bg-[#D4AF37] text-[#120F0D] shadow-sm'
              : 'text-[#A89F91] hover:text-[#F5EFE6]'
          }`}
        >
          Mode Simpel
        </button>
        <button
          type="button"
          onClick={() => setViewMode('detail')}
          className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
            viewMode === 'detail'
              ? 'bg-[#D4AF37] text-[#120F0D] shadow-sm'
              : 'text-[#A89F91] hover:text-[#F5EFE6]'
          }`}
        >
          Mode Detail
        </button>
      </div>

      {viewMode === 'simpel' ? (
        <SimpleModeView />
      ) : (
        <>
          {/* Hero Banner Card */}
          <section
            aria-label="Ringkasan Target BEP dan Modal Besok"
            className="relative overflow-hidden rounded-3xl border border-[#D4AF37]/25 bg-gradient-to-br from-[#231D18] via-[#1B1713] to-[#14110E] p-5 shadow-lg"
          >
            <RegionalMotif
              motifType={province.motifType}
              accentHex={province.accentHex}
            />

            <div className="relative z-10 space-y-3.5">
              {/* Unboxed Typographic Kicker */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium text-[#D6CEC2]">
                <span style={{ color: province.accentLightHex }}>
                  {province.name}
                </span>
                <span aria-hidden="true" className="text-[#D4AF37]/60">
                  ·
                </span>
                <span>Agen Aktif · Deteksi Harga Pasar</span>
              </div>

              {/* Business Name & Big BEP Target Headline */}
              <div>
                <p className="text-xs text-[#A89F91] mb-1">
                  {province.businessName} · {province.branchSummary}
                </p>
                <h2 className="font-serif-display text-[25px] leading-[1.2] font-semibold text-[#F5EFE6] [text-wrap:balance] tabular-nums">
                  Target BEP: {bepResult.bepPortions} Porsi /{' '}
                  <span className="text-[#E5C158]">
                    {formatRupiah(bepResult.bepRevenue)}
                  </span>
                </h2>
              </div>

              {/* Hairline Divider & 2-Column Capital / Margin Summary */}
              <div className="pt-3 border-t border-white/10 grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[11px] text-[#A89F91]">
                    Estimasi Belanja Besok
                  </p>
                  <p className="font-mono-num text-[15px] font-semibold text-[#F5EFE6] mt-0.5">
                    {formatRupiah(bepResult.tomorrowCapitalEstimate)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#A89F91]">
                    Margin Hari Ini vs Kemarin
                  </p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="font-mono-num text-[15px] font-semibold text-[#F5EFE6]">
                      {formatDecimalID(bepResult.todayMarginPct)}%
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 text-[11px] font-mono-num font-medium ${
                        marginUp ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {marginUp ? (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowDownRight className="w-3.5 h-3.5" />
                      )}
                      {marginUp ? '+' : ''}
                      {formatDecimalID(bepResult.marginDeltaPct)}%
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-[#8E8578] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={`Cari bahan baku, menu, atau pemasok ${province.shortLabel}...`}
              aria-label="Cari bahan baku, menu, atau pemasok"
              className="w-full min-h-[46px] rounded-2xl border border-white/10 bg-[#1A1613] pl-10 pr-10 text-sm text-[#F5EFE6] placeholder:text-[#7E766B] focus:outline-none focus:border-[#D4AF37]/60 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Hapus pencarian"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-[#A89F91] hover:text-[#F5EFE6]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="rounded-2xl border border-[#D4AF37]/25 bg-[#1D1916] p-3.5 space-y-2.5">
            <div className="text-xs font-semibold text-[#F5EFE6]">
              Input Kebutuhan Bahan & Kuantitas
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={ingredientInput}
                onChange={(e) => setIngredientInput(e.target.value)}
                placeholder="Nama bahan / menu (misal: Dada Ayam)"
                className="flex-1 rounded-xl border border-white/10 bg-[#120F0D] px-3 py-2 text-xs text-[#F5EFE6]"
              />
              <input
                type="number"
                min={0.1}
                step="any"
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                placeholder="Qty"
                className="w-20 rounded-xl border border-white/10 bg-[#120F0D] px-2.5 py-2 text-xs text-[#F5EFE6]"
              />
              <button
                type="button"
                onClick={handleSubmitRequirement}
                className="rounded-xl bg-[#D4AF37] px-3 py-2 text-xs font-semibold text-[#120F0D]"
              >
                Simpan
              </button>
            </div>
          </div>

          {/* Diamond-Ornament Section Header */}
          <SectionOrnamentTitle
            title={
              activeFilter === 'BEP Menu'
                ? 'Analisis BEP & Margin Menu'
                : 'Rekomendasi Belanja & Pemasok'
            }
            accentHex={province.accentHex}
          />

          {/* Content Grid */}
          {activeFilter === 'BEP Menu' ? (
            <div className="space-y-3">
              {filteredMenus.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[#1A1613] p-6 text-center text-xs text-[#A89F91]">
                  Menu yang Anda cari tidak ditemukan di {province.name}.
                </div>
              ) : (
                filteredMenus.map((detail) => (
                  <div
                    key={detail.menu.id}
                    className="rounded-2xl border border-white/10 bg-[#1B1714] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p
                          className="text-[11px] font-medium mb-0.5"
                          style={{ color: province.accentLightHex }}
                        >
                          {detail.menu.localTag} · Est.{' '}
                          {detail.menu.estimatedDailyPortions} porsi/hari
                        </p>
                        <h3 className="text-sm font-semibold text-[#F5EFE6]">
                          {detail.menu.name}
                        </h3>
                      </div>
                      <span className="font-mono-num text-sm font-semibold text-[#E5C158] shrink-0">
                        {formatRupiah(detail.menu.sellingPrice)}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-xs">
                      <div>
                        <span className="text-[11px] text-[#A89F91] block">
                          HPP Terbaru
                        </span>
                        <span className="font-mono-num font-semibold text-[#F5EFE6]">
                          {formatRupiah(detail.hpp)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-[#A89F91] block">
                          Margin / Porsi
                        </span>
                        <span className="font-mono-num font-semibold text-emerald-400">
                          {formatRupiah(detail.marginPerPortion)} (
                          {detail.marginPct}%)
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] text-[#A89F91] block">
                          BEP Menu
                        </span>
                        <span className="font-mono-num font-semibold text-[#F5EFE6]">
                          {detail.bepPortionsSolo} porsi
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {filteredIngredients.length === 0 ? (
                <div className="col-span-2 rounded-2xl border border-white/10 bg-[#1A1613] p-6 text-center space-y-2">
                  <p className="text-xs text-[#A89F91]">
                    Tidak ada bahan baku yang sesuai dengan filter &ldquo;
                    {activeFilter}&rdquo;.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onFilterChange('Semua');
                      onSearchChange('');
                    }}
                    className="text-xs font-semibold text-[#E5C158] hover:underline"
                  >
                    Tampilkan semua bahan
                  </button>
                </div>
              ) : (
                filteredIngredients.map((ing) => {
                  const supplier = supplierMap.get(ing.bestSupplierId);
                  const { qtyToBuy, safetyReduced } = calculateProcurementQty(
                    ing.tomorrowPredictedPortions,
                    ing.recipeUsagePerPortion,
                    ing.baseSafetyStock,
                    ing.currentStock,
                    ing.priceChangePct
                  );
                  const bestQuote =
                    ing.supplierQuotes[ing.bestSupplierId] ?? ing.marketPrice;
                  const isCritical = ing.currentStock <= ing.safetyStock;
                  const isSpiked = ing.priceChangePct >= 10;

                  let statusLabel = 'Pemasok Terbaik';
                  let statusClass =
                    'bg-emerald-950/85 text-emerald-300 border-emerald-400/30';
                  if (isSpiked) {
                    statusLabel = `Harga Naik +${Math.round(ing.priceChangePct)}%`;
                    statusClass =
                      'bg-amber-950/90 text-amber-200 border-amber-400/35';
                  } else if (isCritical) {
                    statusLabel = 'Stok Kritis';
                    statusClass =
                      'bg-rose-950/90 text-rose-200 border-rose-400/35';
                  }

                  const isJustAdded = recentlyAddedId === ing.id;

                  return (
                    <article
                      key={ing.id}
                      className="group rounded-2xl border border-white/10 bg-[#1B1714] overflow-hidden flex flex-col justify-between transition-colors hover:border-[#D4AF37]/35"
                    >
                      {/* Card Visual & Single Top-Left Badge */}
                      <div>
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#14110E]">
                          <IngredientCardImage
                            src={ing.imageUrl}
                            alt={ing.name}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#1B1714] via-black/25 to-black/35" />
                          <span
                            className={`absolute top-2.5 left-2.5 rounded-lg border px-2 py-0.5 text-[10px] font-semibold backdrop-blur-sm ${statusClass}`}
                          >
                            {statusLabel}
                          </span>
                        </div>

                        <div className="px-3 pt-2.5 space-y-1">
                          <h3 className="text-[13px] font-semibold text-[#F5EFE6] leading-snug line-clamp-1">
                            {ing.name}
                          </h3>
                          <p className="text-xs font-semibold text-[#E5C158] font-mono-num">
                            {qtyToBuy > 0
                              ? `Beli ${formatDecimalID(qtyToBuy)} ${ing.unit}`
                              : 'Stok Besok Aman'}
                          </p>
                          {safetyReduced && (
                            <p className="text-[10px] text-amber-300 leading-tight">
                              Safety stock -50% (hindari modal tertahan)
                            </p>
                          )}
                          <div className="flex items-start gap-1 text-[11px] text-[#A89F91] pt-0.5">
                            <MapPin className="w-3 h-3 shrink-0 mt-0.5 text-[#D4AF37]/80" />
                            <span className="line-clamp-2 leading-tight">
                              {supplier
                                ? `${supplier.city} · ${supplier.name}`
                                : province.name}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Card Footer: Price, Stock & Cart Button */}
                      <div className="px-3 pb-3 pt-2.5 mt-1 flex items-end justify-between gap-1.5">
                        <div className="min-w-0">
                          <p className="font-mono-num text-xs font-semibold text-[#F5EFE6] truncate">
                            {formatRupiah(bestQuote)}
                            <span className="text-[10px] font-normal text-[#A89F91]">
                              /{ing.unit}
                            </span>
                          </p>
                          <p className="text-[10px] text-[#A89F91] font-mono-num">
                            Sisa {formatDecimalID(ing.currentStock)} {ing.unit}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onAddIngredientToDraft(ing)}
                          aria-label={`Tambah ${ing.name} ke draf PO`}
                          className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-all shrink-0 ${
                            isJustAdded
                              ? 'bg-emerald-500 text-[#0E0C0A]'
                              : 'bg-[#28221D] text-[#E5C158] border border-[#D4AF37]/30 hover:bg-[#D4AF37] hover:text-[#120F0D]'
                          }`}
                        >
                          {isJustAdded ? (
                            <Check className="w-4 h-4" />
                          ) : (
                            <ShoppingCart className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}

          {/* Pending PO Draft Summary Card on Home */}
          {pendingPOs.length > 0 && (
            <section
              aria-label="Draf Pesanan Menunggu Persetujuan"
              className="rounded-2xl border border-[#D4AF37]/35 bg-[#221C16] p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-medium text-amber-300">
                    {pendingPOs.length} Draf PO Menunggu Persetujuan Anda
                  </p>
                  <h3 className="text-sm font-semibold text-[#F5EFE6]">
                    {pendingPOs[0].triggerTitle}
                  </h3>
                </div>
                <span className="font-mono-num text-sm font-semibold text-[#E5C158] shrink-0">
                  {formatRupiah(pendingPOs[0].totalAmount)}
                </span>
              </div>

              <p className="text-xs text-[#C7BEB0] line-clamp-2">
                Pemasok: {pendingPOs[0].supplierName} (
                {pendingPOs[0].supplierCity}) · Hemat{' '}
                {formatRupiah(pendingPOs[0].savingsAmount)}
              </p>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenAlertForPO(pendingPOs[0])}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#120F0D] text-xs font-semibold transition-colors"
                >
                  Tinjau &amp; Setujui
                </button>
                <button
                  type="button"
                  onClick={onOpenOrderTab}
                  className="min-h-[42px] px-3.5 rounded-xl border border-white/15 text-xs font-medium text-[#D6CEC2] hover:bg-white/5 inline-flex items-center gap-1"
                >
                  <span>Semua PO</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};