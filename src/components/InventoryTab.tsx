import React, { useState } from 'react';
import { Award, MapPin, Minus, Plus, Star, Truck } from 'lucide-react';
import { Ingredient, ProvinceConfig } from '../types/stockpilot';
import {
  DynamicBEPResult,
  formatDecimalID,
  formatRupiah,
  rankSuppliersForIngredient,
} from '../utils/calculations';
import { SectionOrnamentTitle } from './RegionalMotif';

interface InventoryTabProps {
  province: ProvinceConfig;
  ingredients: Ingredient[];
  bepResult: DynamicBEPResult;
  onAdjustStock: (ingredientId: string, delta: number) => void;
}

export const InventoryTab: React.FC<InventoryTabProps> = ({
  province,
  ingredients,
  bepResult,
  onAdjustStock,
}) => {
  const [selectedIngredientId, setSelectedIngredientId] = useState<string>(
    ingredients[0]?.id ?? 'dada-ayam'
  );

  const selectedIngredient =
    ingredients.find((i) => i.id === selectedIngredientId) ?? ingredients[0];

  const rankedSuppliers = selectedIngredient
    ? rankSuppliersForIngredient(province.suppliers, selectedIngredient, 10)
    : [];

  return (
    <div className="space-y-5">
      {/* 1. Warehouse Stock Progress Bars */}
      <section aria-label="Sisa Stok Gudang" className="space-y-3">
        <SectionOrnamentTitle
          title="Sisa Stok Gudang Harian"
          accentHex={province.accentHex}
        />

        <div className="rounded-2xl border border-white/10 bg-coal divide-y divide-white/10">
          {ingredients.map((ing) => {
            const pct = Math.min(
              100,
              Math.round((ing.currentStock / ing.maxCapacity) * 100)
            );
            const safetyPct = Math.min(
              100,
              Math.round((ing.safetyStock / ing.maxCapacity) * 100)
            );
            const isCritical = ing.currentStock <= ing.safetyStock;
            const isWarning = !isCritical && ing.currentStock <= ing.safetyStock * 1.4;

            const barColor = isCritical
              ? '#F43F5E'
              : isWarning
                ? '#E1FB15'
                : '#10B981';

            const statusLabel = isCritical
              ? 'Kritis'
              : isWarning
                ? 'Menipis'
                : 'Aman';

            return (
              <div key={ing.id} className="p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-[13px] font-semibold text-white truncate">
                        {ing.name}
                      </h3>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                          isCritical
                            ? 'bg-rose-500/15 text-rose-300'
                            : isWarning
                              ? 'bg-lime/15 text-lime'
                              : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-white/65 font-mono-num">
                      Sisa {formatDecimalID(ing.currentStock)} / {ing.maxCapacity}{' '}
                      {ing.unit} · Batas aman {formatDecimalID(ing.safetyStock)}{' '}
                      {ing.unit}
                    </p>
                  </div>

                  {/* Quick +/- Stock Adjuster */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAdjustStock(ing.id, -0.5)}
                      aria-label={`Kurangi stok ${ing.name}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-white/10 bg-black flex items-center justify-center text-white/75 hover:text-white hover:border-lime/40"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onAdjustStock(ing.id, 0.5)}
                      aria-label={`Tambah stok ${ing.name}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-white/10 bg-black flex items-center justify-center text-white/75 hover:text-white hover:border-lime/40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar with Safety Threshold Marker */}
                <div className="relative h-2 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: barColor,
                    }}
                  />
                  <div
                    title="Batas Safety Stock"
                    className="absolute top-0 bottom-0 w-0.5 bg-white ring-1 ring-black"
                    style={{ left: `${safetyPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Real-Time Menu & HPP */}
      <section aria-label="Daftar Menu dan HPP Real-Time" className="space-y-3">
        <SectionOrnamentTitle
          title="Menu &amp; HPP Real-Time"
          accentHex={province.accentHex}
        />

        <div className="space-y-2.5">
          {bepResult.menuDetails.map((detail) => (
            <div
              key={detail.menu.id}
              className="rounded-2xl border border-white/10 bg-coal p-3.5 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-[13px] font-semibold text-white">
                    {detail.menu.name}
                  </h3>
                  <p className="text-[11px] text-white/65">
                    {detail.menu.localTag} · Est. {detail.menu.estimatedDailyPortions}{' '}
                    porsi/hari
                  </p>
                </div>
                <span className="font-mono-num text-xs font-semibold text-white shrink-0">
                  Jual {formatRupiah(detail.menu.sellingPrice)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-[11px]">
                <div>
                  <span className="text-white/65 block">HPP Bahan+Ops</span>
                  <span className="font-mono-num font-semibold text-white">
                    {formatRupiah(detail.hpp)}
                  </span>
                </div>
                <div>
                  <span className="text-white/65 block">Laba Kotor</span>
                  <span className="font-mono-num font-semibold text-emerald-400">
                    {formatRupiah(detail.marginPerPortion)} ({detail.marginPct}%)
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-white/65 block">BEP Solo</span>
                  <span className="font-mono-num font-semibold text-white">
                    {detail.bepPortionsSolo} porsi
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Best Supplier Ranking Comparison */}
      <section
        aria-label="Perbandingan Peringkat Pemasok Terbaik"
        className="space-y-3"
      >
        <SectionOrnamentTitle
          title={`Peringkat Pemasok ${province.shortLabel}`}
          accentHex={province.accentHex}
        />

        {/* Ingredient selector for supplier price comparison */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {ingredients.map((ing) => {
            const active = ing.id === selectedIngredient?.id;
            return (
              <button
                key={ing.id}
                type="button"
                onClick={() => setSelectedIngredientId(ing.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-lime text-black'
                    : 'bg-coal text-white/75 border border-white/10'
                }`}
              >
                {ing.name}
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          {rankedSuppliers.map((item, idx) => {
            const isTop = idx === 0;
            return (
              <div
                key={item.supplier.id}
                className={`rounded-2xl border p-3.5 space-y-2 ${
                  isTop
                    ? 'bg-coal border-lime/45'
                    : 'bg-coal border-white/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center justify-center h-5 w-5 rounded-md text-[11px] font-mono-num font-bold ${
                          isTop
                            ? 'bg-lime text-black'
                            : 'bg-white/10 text-white/75'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <h4 className="text-[13px] font-semibold text-white truncate">
                        {item.supplier.name}
                      </h4>
                      {isTop && (
                        <Award className="w-3.5 h-3.5 text-lime shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-white/65 mt-0.5 flex items-center gap-1">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {item.supplier.city} · {item.supplier.district} ({item.supplier.distanceKm} km)
                      </span>
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="font-mono-num text-xs font-semibold text-white">
                      {formatRupiah(item.unitPrice)}/{selectedIngredient?.unit}
                    </p>
                    <p className="text-[10px] text-white/65 font-mono-num">
                      Ongkir {formatRupiah(item.supplier.shippingCost)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-white/75 pt-1.5 border-t border-white/10">
                  <span className="inline-flex items-center gap-1">
                    <Truck className="w-3 h-3 text-white/65" />
                    <span>{item.supplier.stockAvailability}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono-num">
                    <Star className="w-3 h-3 text-lime fill-lime" />
                    <span>{item.supplier.rating}</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};