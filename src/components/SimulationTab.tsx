import React from 'react';
import {
  Check,
  Clock3,
  Cpu,
  Flame,
  Loader2,
  MapPin,
  PackageOpen,
  RotateCcw,
} from 'lucide-react';
import { PROVINCE_CONFIGS } from '../data/provinces';
import {
  AgentScenario,
  AgentToolTrace,
  ProvinceConfig,
  ProvinceId,
} from '../types/stockpilot';
import { SectionOrnamentTitle } from './RegionalMotif';

interface SimulationTabProps {
  province: ProvinceConfig;
  isRunningAgent: boolean;
  activeScenario: AgentScenario | null;
  lastEngineSource: 'Gemini AI Agent' | 'Smart Local Engine' | null;
  lastToolTraces: AgentToolTrace[];
  onSwitchProvince: (provinceId: ProvinceId) => void;
  onRunScenario: (scenario: AgentScenario) => void;
  onResetProvinceData: () => void;
}

export const SimulationTab: React.FC<SimulationTabProps> = ({
  province,
  isRunningAgent,
  activeScenario,
  lastEngineSource,
  lastToolTraces,
  onSwitchProvince,
  onRunScenario,
  onResetProvinceData,
}) => {
  return (
    <div className="space-y-5">
      {/* Province Quick Switcher */}
      <section aria-label="Pemilih Provinsi Cepat" className="space-y-3">
        <SectionOrnamentTitle
          title="Pemilih Provinsi &amp; Tema Lokal"
          accentHex={province.accentHex}
        />

        <div className="grid grid-cols-1 gap-2.5">
          {(Object.keys(PROVINCE_CONFIGS) as ProvinceId[]).map((pid) => {
            const item = PROVINCE_CONFIGS[pid];
            const isSelected = pid === province.id;
            return (
              <button
                key={pid}
                type="button"
                onClick={() => onSwitchProvince(pid)}
                disabled={isRunningAgent}
                className={`w-full min-h-[60px] rounded-2xl border p-3.5 flex items-center justify-between text-left transition-all ${
                  isSelected
                    ? 'bg-coal border-lime/60'
                    : 'bg-coal border-white/10 hover:border-white/25'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0 border border-white/10"
                    style={{ backgroundColor: `${item.accentHex}26` }}
                  >
                    <MapPin
                      className="w-4 h-4"
                      style={{ color: item.accentLightHex }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {item.name}
                      </span>
                      <span
                        className="text-[11px] font-medium"
                        style={{ color: item.accentLightHex }}
                      >
                        · {item.localCulinaryNote}
                      </span>
                    </div>
                    <p className="text-xs text-white/65 truncate">
                      {item.businessName}
                    </p>
                  </div>
                </div>
                {isSelected && (
                  <Check className="w-4 h-4 text-lime shrink-0 ml-2" />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Instant Autonomous Agent Triggers */}
      <section aria-label="Pemicu Simulasi Agen Otonom" className="space-y-3">
        <SectionOrnamentTitle
          title="Pengujian Agen AI Otonom"
          accentHex={province.accentHex}
        />

        <p className="text-xs text-white/65 leading-relaxed">
          Pilih skenario untuk memicu agen otonom menghitung ulang HPP &amp; BEP, memilih pemasok terbaik di{' '}
          <strong className="text-white">{province.name}</strong>, menyusun draf PO, dan memunculkan modal persetujuan.
        </p>

        <div className="space-y-2.5">
          {/* Button 1: Chili Spike 30% */}
          <button
            type="button"
            onClick={() => onRunScenario('chili_spike_30')}
            disabled={isRunningAgent}
            className="w-full min-h-[64px] rounded-2xl border border-lime/35 bg-gradient-to-r from-lime/15 to-coal hover:from-lime/25 p-4 flex items-center gap-3.5 text-left transition-all disabled:opacity-60"
          >
            <div className="h-10 w-10 rounded-xl bg-lime/20 text-lime flex items-center justify-center shrink-0">
              {isRunningAgent && activeScenario === 'chili_spike_30' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Flame className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">
                Simulasi Harga Cabai Rawit Naik 30%
              </p>
              <p className="text-[11px] text-white/75">
                Hitung ulang BEP, turunkan safety stock 50%, alihkan ke pemasok termurah
              </p>
            </div>
          </button>

          {/* Button 2: Critical Chicken Stock */}
          <button
            type="button"
            onClick={() => onRunScenario('chicken_critical_stock')}
            disabled={isRunningAgent}
            className="w-full min-h-[64px] rounded-2xl border border-rose-400/35 bg-gradient-to-r from-rose-500/15 to-coal hover:from-rose-500/25 p-4 flex items-center gap-3.5 text-left transition-all disabled:opacity-60"
          >
            <div className="h-10 w-10 rounded-xl bg-rose-500/20 text-rose-300 flex items-center justify-center shrink-0">
              {isRunningAgent && activeScenario === 'chicken_critical_stock' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <PackageOpen className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">
                Simulasi Stok Dada Ayam Kritis (Sisa 1,5 kg)
              </p>
              <p className="text-[11px] text-white/75">
                Hitung kebutuhan presisi besok &amp; siapkan PO pengadaan darurat
              </p>
            </div>
          </button>

          {/* Button 3: Closing Audit 21.00 WIB */}
          <button
            type="button"
            onClick={() => onRunScenario('closing_audit_2100')}
            disabled={isRunningAgent}
            className="w-full min-h-[64px] rounded-2xl border border-lime/40 bg-gradient-to-r from-lime/15 to-coal hover:from-lime/25 p-4 flex items-center gap-3.5 text-left transition-all disabled:opacity-60"
          >
            <div className="h-10 w-10 rounded-xl bg-lime/20 text-lime flex items-center justify-center shrink-0">
              {isRunningAgent && activeScenario === 'closing_audit_2100' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Clock3 className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">
                Jalankan Analisis Tutup Toko (21.00 WIB)
              </p>
              <p className="text-[11px] text-white/75">
                Audit seluruh stok gudang, harga pasar, &amp; susun draf PO lengkap besok
              </p>
            </div>
          </button>

          {/* Reset Demo Data */}
          <button
            type="button"
            onClick={onResetProvinceData}
            disabled={isRunningAgent}
            className="w-full min-h-[44px] rounded-xl border border-white/10 bg-coal hover:bg-white/5 text-xs font-medium text-white/75 inline-flex items-center justify-center gap-2 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Simulasi ke Kondisi Awal</span>
          </button>
        </div>
      </section>

      {/* Agent Function-Calling Execution Trace */}
      {lastToolTraces.length > 0 && (
        <section
          aria-label="Jejak Eksekusi Tool Agen"
          className="rounded-2xl border border-white/10 bg-coal p-4 space-y-3"
        >
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <Cpu className="w-3.5 h-3.5 text-lime" />
              <span>Jejak Function Calling Agen</span>
            </span>
            {lastEngineSource && (
              <span className="text-[11px] text-white/65 font-medium">
                {lastEngineSource}
              </span>
            )}
          </div>

          <div className="space-y-2 border-t border-white/10 pt-2.5">
            {lastToolTraces.map((trace, i) => (
              <div key={`${trace.toolName}-${i}`} className="text-xs space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-[11px] font-semibold text-white">
                    {i + 1}. {trace.toolName}()
                  </span>
                  <span className="font-mono-num text-[10px] text-white/60">
                    {trace.timestamp}
                  </span>
                </div>
                <p className="text-[11px] text-white/75 leading-snug">
                  {trace.summary}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
