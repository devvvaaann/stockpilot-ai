import React, { useState } from 'react';
import { Check, Compass, Loader2, MapPin, X } from 'lucide-react';
import { PROVINCE_CONFIGS } from '../data/provinces';
import { ProvinceId } from '../types/stockpilot';

interface LocationSheetProps {
  isOpen: boolean;
  activeProvinceId: ProvinceId;
  detectedNote: string | null;
  onSelectProvince: (id: ProvinceId, note?: string) => void;
  onClose: () => void;
}

export const LocationSheet: React.FC<LocationSheetProps> = ({
  isOpen,
  activeProvinceId,
  detectedNote,
  onSelectProvince,
  onClose,
}) => {
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleDetectGPS = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Browser Anda tidak mendukung deteksi GPS.');
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await fetch('/api/location/detect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            }),
          });
          const data = await res.json();
          if (res.ok && data.provinceId) {
            onSelectProvince(
              data.provinceId,
              `GPS terdeteksi (${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(
                2
              )}) · Hub terdekat: ${data.provinceName}`
            );
            onClose();
          } else {
            setGeoError('Gagal mencocokkan wilayah pemasok.');
          }
        } catch {
          setGeoError('Gagal terhubung ke layanan lokasi.');
        } finally {
          setIsLocating(false);
        }
      },
      () => {
        setIsLocating(false);
        setGeoError(
          'Izin lokasi ditolak atau tidak tersedia. Silakan pilih simulasi provinsi di bawah.'
        );
      },
      { timeout: 8000 }
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-sheet-title"
    >
      <div className="w-full max-w-[460px] rounded-t-3xl sm:rounded-3xl border border-lime/25 bg-coal p-5 space-y-4 shadow-2xl">
        <div className="mx-auto h-1 w-10 rounded-full bg-white/15 sm:hidden" />

        <div className="flex items-center justify-between">
          <div>
            <h3
              id="location-sheet-title"
              className="font-serif-display text-lg font-semibold text-white"
            >
              Lokasi &amp; Kearifan Lokal
            </h3>
            <p className="text-xs text-white/65">
              Tema warna, pemasok terbaik, dan harga pasar mengikuti provinsi aktif
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemilih lokasi"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-white/65 hover:bg-white/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Real Browser GPS Trigger */}
        <button
          type="button"
          onClick={handleDetectGPS}
          disabled={isLocating}
          className="w-full min-h-[48px] rounded-2xl border border-lime/35 bg-lime/12 hover:bg-lime/20 px-4 py-3 flex items-center justify-between text-left transition-colors disabled:opacity-60"
        >
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-lime/20 flex items-center justify-center text-lime shrink-0">
              {isLocating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Compass className="w-4 h-4" />
              )}
            </div>
            <div>
              <p className="text-sm font-semibold text-white">
                {isLocating ? 'Mendeteksi Koordinat GPS...' : 'Deteksi Lokasi GPS Otomatis'}
              </p>
              <p className="text-[11px] text-white/65">
                Cocokkan posisi perangkat ke sentra pemasok terdekat
              </p>
            </div>
          </div>
        </button>

        {detectedNote && (
          <p className="text-[11px] text-mint bg-mint/10 border border-mint/20 rounded-xl px-3 py-2">
            {detectedNote}
          </p>
        )}

        {geoError && (
          <p className="text-[11px] text-lime bg-lime/10 border border-lime/20 rounded-xl px-3 py-2">
            {geoError}
          </p>
        )}

        <div className="space-y-2">
          <p className="text-xs font-medium text-white/65">
            Atau Pilih Simulasi Provinsi
          </p>
          {(Object.keys(PROVINCE_CONFIGS) as ProvinceId[]).map((pid) => {
            const prov = PROVINCE_CONFIGS[pid];
            const isSelected = pid === activeProvinceId;
            return (
              <button
                key={pid}
                type="button"
                onClick={() => {
                  onSelectProvince(pid, `Simulasi wilayah aktif: ${prov.name}`);
                  onClose();
                }}
                className={`w-full min-h-[60px] rounded-2xl border p-3.5 flex items-center justify-between text-left transition-all ${
                  isSelected
                    ? 'bg-black border-lime/60'
                    : 'bg-black border-white/10 hover:border-white/20'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${prov.accentHex}24` }}
                  >
                    <MapPin
                      className="w-4 h-4"
                      style={{ color: prov.accentLightHex }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {prov.name}
                      </span>
                      <span className="text-[11px] text-white/65">
                        · {prov.localCulinaryNote}
                      </span>
                    </div>
                    <p className="text-xs text-white/65 truncate">
                      {prov.businessName}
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
      </div>
    </div>
  );
};
