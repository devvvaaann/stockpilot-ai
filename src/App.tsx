import React, { useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  Home,
  MapPin,
  MessageCircleQuestionMark,
  PackageCheck,
  Sparkles,
} from 'lucide-react';
import type { Business } from './ai/business';
import { applyProposal, type Proposal } from './ai/proposals';
import { useAssistant } from './ai/useAssistant';
import { PROVINCE_CONFIGS } from './data/provinces';
import {
  AgentScenario,
  AgentToolTrace,
  FilterCategory,
  Ingredient,
  NavTab,
  ProactiveAlert,
  ProvinceId,
  PurchaseOrder,
} from './types/stockpilot';
import {
  calculateProcurementQty,
  formatDecimalID,
  formatRupiah,
  simulateDynamicBEP,
  withCurrentRecipes,
  withMenuPrices,
} from './utils/calculations';
import { AssistantTab } from './components/AssistantTab';
import { HomeTab } from './components/HomeTab';
import { InventoryTab } from './components/InventoryTab';
import { OrdersTab } from './components/OrdersTab';
import { SimulationTab } from './components/SimulationTab';
import { LocationSheet } from './components/LocationSheet';
import { ProactiveAlertModal } from './components/ProactiveAlertModal';

const STORAGE_KEY = 'stockpilot_ai_state_v1';

function createInitialPOForProvince(provinceId: ProvinceId): PurchaseOrder {
  const prov = PROVINCE_CONFIGS[provinceId];
  const primaryIng = prov.ingredients[0];
  const calc = calculateProcurementQty(
    primaryIng.tomorrowPredictedPortions,
    primaryIng.recipeUsagePerPortion,
    primaryIng.baseSafetyStock,
    primaryIng.currentStock,
    primaryIng.priceChangePct
  );
  const topSupplier =
    prov.suppliers.find((s) => s.id === primaryIng.bestSupplierId) ??
    prov.suppliers[0];
  const unitPrice =
    primaryIng.supplierQuotes[topSupplier.id] ?? primaryIng.marketPrice;
  const qty = Math.max(1, calc.qtyToBuy);
  const subtotal = Math.round(qty * unitPrice);
  const bep = simulateDynamicBEP(prov, prov.ingredients);

  return {
    id: `po-init-${provinceId}`,
    poNumber: `PO-${prov.shortLabel.toUpperCase()}-1042`,
    createdAt: '06.15 WIB',
    provinceId,
    supplierId: topSupplier.id,
    supplierName: topSupplier.name,
    supplierCity: topSupplier.city,
    supplierPhone: topSupplier.phone,
    items: [
      {
        ingredientId: primaryIng.id,
        name: primaryIng.name,
        qty,
        unit: primaryIng.unit,
        unitPrice,
        subtotal,
      },
    ],
    shippingCost: topSupplier.shippingCost,
    totalAmount: subtotal + topSupplier.shippingCost,
    status: 'Menunggu Persetujuan',
    triggerTitle: `Persiapan Stok Pagi ${primaryIng.name}`,
    riskBadge: 'Restok Rutin Besok',
    agentReasoning: `Kebutuhan ${primaryIng.name} untuk proyeksi ${primaryIng.tomorrowPredictedPortions} porsi besok adalah ${formatDecimalID(
      qty
    )} ${primaryIng.unit}. Pemasok terbaik di ${prov.name} adalah ${
      topSupplier.name
    } (${topSupplier.city}) dengan harga ${formatRupiah(unitPrice)}/${
      primaryIng.unit
    }.`,
    bepBefore: bep.bepPortions,
    bepAfter: bep.bepPortions,
    savingsAmount: 38500,
  };
}

interface PersistedState {
  provinceId: ProvinceId;
  ingredientsByProvince: Record<ProvinceId, Ingredient[]>;
  orders: PurchaseOrder[];
  /** Selling prices the owner changed, by menu id. Missing in data saved by older versions. */
  menuPrices?: Record<string, number>;
}

function loadInitialState(): PersistedState {
  const defaultIngredients: Record<ProvinceId, Ingredient[]> = {
    'jawa-barat': JSON.parse(
      JSON.stringify(PROVINCE_CONFIGS['jawa-barat'].ingredients)
    ),
    'di-yogyakarta': JSON.parse(
      JSON.stringify(PROVINCE_CONFIGS['di-yogyakarta'].ingredients)
    ),
    'sumatera-barat': JSON.parse(
      JSON.stringify(PROVINCE_CONFIGS['sumatera-barat'].ingredients)
    ),
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed.provinceId && PROVINCE_CONFIGS[parsed.provinceId]) {
        for (const province of Object.values(PROVINCE_CONFIGS)) {
          parsed.ingredientsByProvince[province.id] = withCurrentRecipes(
            province,
            parsed.ingredientsByProvince[province.id]
          );
        }
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }

  return {
    provinceId: 'jawa-barat',
    ingredientsByProvince: defaultIngredients,
    orders: [createInitialPOForProvince('jawa-barat')],
  };
}

export default function App() {
  const initialState = useMemo(() => loadInitialState(), []);

  const [provinceId, setProvinceId] = useState<ProvinceId>(
    initialState.provinceId
  );
  const [ingredientsByProvince, setIngredientsByProvince] = useState<
    Record<ProvinceId, Ingredient[]>
  >(initialState.ingredientsByProvince);
  const [orders, setOrders] = useState<PurchaseOrder[]>(initialState.orders);
  const [menuPrices, setMenuPrices] = useState<Record<string, number>>(
    initialState.menuPrices ?? {}
  );

  const assistant = useAssistant();
  const [usedCardIds, setUsedCardIds] = useState<string[]>([]);

  const [activeTab, setActiveTab] = useState<NavTab>('beranda');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterCategory>('Semua');

  const [isLocationOpen, setIsLocationOpen] = useState(false);
  const [detectedLocationNote, setDetectedLocationNote] = useState<string | null>(
    null
  );

  const [isRunningAgent, setIsRunningAgent] = useState(false);
  const [activeScenario, setActiveScenario] = useState<AgentScenario | null>(
    null
  );
  const [lastEngineSource, setLastEngineSource] = useState<
    'Gemini AI Agent' | 'Smart Local Engine' | null
  >(null);
  const [lastToolTraces, setLastToolTraces] = useState<AgentToolTrace[]>([]);

  const [activeAlert, setActiveAlert] = useState<ProactiveAlert | null>(null);
  const [isDispatchingId, setIsDispatchingId] = useState<string | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      const payload: PersistedState = {
        provinceId,
        ingredientsByProvince,
        orders,
        menuPrices,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }, [provinceId, ingredientsByProvince, orders, menuPrices]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const activeProvince = useMemo(
    () => withMenuPrices(PROVINCE_CONFIGS[provinceId], menuPrices),
    [provinceId, menuPrices]
  );
  const activeIngredients = ingredientsByProvince[provinceId];

  const bepResult = useMemo(
    () => simulateDynamicBEP(activeProvince, activeIngredients),
    [activeProvince, activeIngredients]
  );

  const provinceOrders = useMemo(
    () => orders.filter((o) => o.provinceId === provinceId),
    [orders, provinceId]
  );

  const business = useMemo<Business>(
    () => ({
      province: activeProvince,
      ingredients: activeIngredients,
      orders: provinceOrders,
    }),
    [activeProvince, activeIngredients, provinceOrders]
  );

  const pendingPOs = useMemo(
    () => provinceOrders.filter((o) => o.status === 'Menunggu Persetujuan'),
    [provinceOrders]
  );

  const activeAlertPO = useMemo(() => {
    if (!activeAlert) return null;
    return orders.find((o) => o.id === activeAlert.poId) ?? null;
  }, [activeAlert, orders]);

  const handleSelectProvince = (newProvinceId: ProvinceId, note?: string) => {
    setProvinceId(newProvinceId);
    if (note) setDetectedLocationNote(note);
    if (newProvinceId !== provinceId) assistant.reset();

    // Ensure the province has at least one pending demo PO if none exists yet
    setOrders((prev) => {
      const hasAnyForProv = prev.some((o) => o.provinceId === newProvinceId);
      if (hasAnyForProv) return prev;
      return [createInitialPOForProvince(newProvinceId), ...prev];
    });

    showToast(
      `Tema & pemasok disesuaikan ke ${PROVINCE_CONFIGS[newProvinceId].name}`
    );
  };

  const handleAdjustStock = (ingredientId: string, delta: number) => {
    setIngredientsByProvince((prev) => {
      const list = prev[provinceId].map((ing) => {
        if (ing.id !== ingredientId) return ing;
        const nextStock = Math.max(
          0,
          Math.min(ing.maxCapacity, Number((ing.currentStock + delta).toFixed(1)))
        );
        return { ...ing, currentStock: nextStock };
      });
      return { ...prev, [provinceId]: list };
    });
  };

  const handleAddIngredientToDraft = (ing: Ingredient) => {
    const calc = calculateProcurementQty(
      ing.tomorrowPredictedPortions,
      ing.recipeUsagePerPortion,
      ing.baseSafetyStock,
      ing.currentStock,
      ing.priceChangePct
    );
    const qty = Math.max(1, calc.qtyToBuy || 2);
    const topSupplier =
      activeProvince.suppliers.find((s) => s.id === ing.bestSupplierId) ??
      activeProvince.suppliers[0];
    const unitPrice =
      ing.supplierQuotes[topSupplier.id] ?? ing.marketPrice;
    const subtotal = Math.round(qty * unitPrice);

    const existingPending = orders.find(
      (o) =>
        o.provinceId === provinceId &&
        o.status === 'Menunggu Persetujuan' &&
        o.supplierId === topSupplier.id
    );

    if (existingPending) {
      setOrders((prev) =>
        prev.map((o) => {
          if (o.id !== existingPending.id) return o;
          const hasItem = o.items.some((it) => it.ingredientId === ing.id);
          const nextItems = hasItem
            ? o.items.map((it) =>
                it.ingredientId === ing.id
                  ? {
                      ...it,
                      qty: Number((it.qty + qty).toFixed(1)),
                      subtotal: Math.round((it.qty + qty) * unitPrice),
                    }
                  : it
              )
            : [
                ...o.items,
                {
                  ingredientId: ing.id,
                  name: ing.name,
                  qty,
                  unit: ing.unit,
                  unitPrice,
                  subtotal,
                },
              ];
          const nextTotal =
            nextItems.reduce((s, it) => s + it.subtotal, 0) + o.shippingCost;
          return {
            ...o,
            items: nextItems,
            totalAmount: nextTotal,
          };
        })
      );
    } else {
      const newPO: PurchaseOrder = {
        id: `po-manual-${Date.now()}`,
        poNumber: `PO-${activeProvince.shortLabel.toUpperCase()}-${String(
          Math.floor(1000 + Math.random() * 9000)
        )}`,
        createdAt:
          new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          }) + ' WIB',
        provinceId,
        supplierId: topSupplier.id,
        supplierName: topSupplier.name,
        supplierCity: topSupplier.city,
        supplierPhone: topSupplier.phone,
        items: [
          {
            ingredientId: ing.id,
            name: ing.name,
            qty,
            unit: ing.unit,
            unitPrice,
            subtotal,
          },
        ],
        shippingCost: topSupplier.shippingCost,
        totalAmount: subtotal + topSupplier.shippingCost,
        status: 'Menunggu Persetujuan',
        triggerTitle: `Draf Belanja ${ing.name}`,
        riskBadge: 'Tambah dari Beranda',
        agentReasoning: `Ditambahkan ke draf PO untuk ${topSupplier.name} (${topSupplier.city}).`,
        bepBefore: bepResult.bepPortions,
        bepAfter: bepResult.bepPortions,
        savingsAmount: Math.max(
          8000,
          Math.round((ing.regularPrice - unitPrice) * qty)
        ),
      };
      setOrders((prev) => [newPO, ...prev]);
    }

    setRecentlyAddedId(ing.id);
    setTimeout(() => {
      setRecentlyAddedId((curr) => (curr === ing.id ? null : curr));
    }, 1400);
    showToast(
      `${ing.name} (${formatDecimalID(qty)} ${ing.unit}) masuk draf PO`
    );
  };

  const handleRunScenario = async (scenario: AgentScenario) => {
    setIsRunningAgent(true);
    setActiveScenario(scenario);

    try {
      const res = await fetch('/api/agent/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provinceId,
          scenario,
          currentIngredients: activeIngredients,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menjalankan agen');
      }

      if (data.updatedIngredients) {
        setIngredientsByProvince((prev) => ({
          ...prev,
          [provinceId]: data.updatedIngredients,
        }));
      }

      if (data.poDraft) {
        setOrders((prev) => [data.poDraft, ...prev]);
      }

      if (data.alert) {
        setLastEngineSource(data.alert.engineSource);
        setLastToolTraces(data.alert.toolTraces || []);
        setActiveAlert(data.alert);
      }
    } catch {
      showToast('Terjadi kendala saat menjalankan agen. Coba lagi.');
    } finally {
      setIsRunningAgent(false);
      setActiveScenario(null);
    }
  };

  const handleResetProvinceData = () => {
    setIngredientsByProvince((prev) => ({
      ...prev,
      [provinceId]: JSON.parse(
        JSON.stringify(PROVINCE_CONFIGS[provinceId].ingredients)
      ),
    }));
    setOrders((prev) => [
      createInitialPOForProvince(provinceId),
      ...prev.filter((o) => o.provinceId !== provinceId),
    ]);
    setMenuPrices((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(
          ([menuId]) => !activeProvince.menus.some((m) => m.id === menuId)
        )
      )
    );
    assistant.reset();
    setLastToolTraces([]);
    setLastEngineSource(null);
    showToast(`Data ${activeProvince.name} dikembalikan ke kondisi awal`);
  };

  const handleApproveAndSendPO = async (
    po: PurchaseOrder
  ): Promise<string | null> => {
    setIsDispatchingId(po.id);
    try {
      const res = await fetch('/api/po/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ po }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error('Gagal mengirim PO');

      setOrders((prev) =>
        prev.map((item) =>
          item.id === po.id
            ? {
                ...item,
                status: 'Terkirim ke Pemasok',
                dispatchedAt: data.dispatchedAt,
                whatsappPreview: data.whatsappPreview,
              }
            : item
        )
      );

      // Update warehouse stock simulation upon approved restock
      setIngredientsByProvince((prev) => {
        const updatedList = prev[po.provinceId].map((ing) => {
          const orderedItem = po.items.find((it) => it.ingredientId === ing.id);
          if (!orderedItem) return ing;
          return {
            ...ing,
            currentStock: Number(
              Math.min(
                ing.maxCapacity,
                ing.currentStock + orderedItem.qty
              ).toFixed(1)
            ),
          };
        });
        return { ...prev, [po.provinceId]: updatedList };
      });

      showToast(`${po.poNumber} terkirim ke ${po.supplierName}`);
      return data.whatsappPreview as string;
    } catch {
      showToast('Gagal mengirim PO. Silakan coba lagi.');
      return null;
    } finally {
      setIsDispatchingId(null);
    }
  };

  const handleDismissPO = (poId: string) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === poId ? { ...o, status: 'Diabaikan' } : o
      )
    );
    if (activeAlert?.poId === poId) {
      setActiveAlert(null);
    }
    showToast('Draf PO diabaikan');
  };

  const handleAskAssistant = (question: string) =>
    assistant.send(
      { provinceId, ingredients: activeIngredients, orders, menuPrices },
      question
    );

  const handleAcceptProposal = (proposal: Proposal) => {
    const next = applyProposal(
      { ingredients: activeIngredients, orders, menuPrices },
      proposal,
      activeProvince,
      new Date()
    );
    setIngredientsByProvince((prev) => ({
      ...prev,
      [provinceId]: next.ingredients,
    }));
    setOrders(next.orders);
    setMenuPrices(next.menuPrices);
    setUsedCardIds((prev) => [...prev, proposal.id]);
  };

  const handleOpenAlertForPO = (po: PurchaseOrder) => {
    setActiveAlert({
      id: `alert-view-${po.id}`,
      poId: po.id,
      riskBadge: po.riskBadge,
      title: po.triggerTitle,
      bepBefore: po.bepBefore,
      bepAfter: po.bepAfter,
      bepRevenueAfter: bepResult.bepRevenue,
      recommendedSupplier: po.supplierName,
      supplierCity: po.supplierCity,
      savingsAmount: po.savingsAmount,
      reasoning: po.agentReasoning,
      engineSource: lastEngineSource ?? 'Smart Local Engine',
      toolTraces: lastToolTraces,
    });
  };

  return (
    <div className="min-h-screen bg-black text-white relative overflow-x-clip">
      {/* Subtle Desktop Ambient Backdrop matching Active Province */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-25 transition-colors duration-500"
        style={{
          background: `radial-gradient(circle at 50% 0%, ${activeProvince.accentHex}33 0%, transparent 55%)`,
        }}
      />

      {/* Centered Mobile Shell (430px–460px premium feel) */}
      <div className="relative mx-auto w-full max-w-[460px] min-h-screen bg-black border-x border-white/[0.07] shadow-2xl flex flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 backdrop-blur-md bg-black/92 border-b border-white/[0.08] px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-serif-display text-[21px] font-semibold leading-tight tracking-tight text-white">
              StockPilot AI
            </h1>
            <p className="text-[11px] text-white/65 truncate">
              Asisten Belanja &amp; Margin UMKM
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsLocationOpen(true)}
            aria-label={`Lokasi aktif ${activeProvince.name}, ketuk untuk ganti atau deteksi GPS`}
            className="min-h-[40px] px-3 py-1.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors hover:bg-white/5"
            style={{
              borderColor: `${activeProvince.accentHex}55`,
              backgroundColor: `${activeProvince.accentHex}18`,
              color: '#FFFFFF',
            }}
          >
            <MapPin
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: activeProvince.accentLightHex }}
            />
            <span className="whitespace-nowrap">{activeProvince.name}</span>
          </button>
        </header>

        {/* Scrollable Main Content */}
        <main
          className={`flex-1 px-4 pt-4 ${
            activeTab === 'tanya' ? 'flex flex-col pb-[64px]' : 'pb-24'
          }`}
        >
          {activeTab === 'beranda' && (
            <HomeTab
              province={activeProvince}
              ingredients={activeIngredients}
              bepResult={bepResult}
              pendingPOs={pendingPOs}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              activeFilter={activeFilter}
              onFilterChange={setActiveFilter}
              onAddIngredientToDraft={handleAddIngredientToDraft}
              onOpenOrderTab={() => setActiveTab('pesanan')}
              onOpenAlertForPO={handleOpenAlertForPO}
              recentlyAddedId={recentlyAddedId}
            />
          )}

          {activeTab === 'stok' && (
            <InventoryTab
              province={activeProvince}
              ingredients={activeIngredients}
              bepResult={bepResult}
              onAdjustStock={handleAdjustStock}
            />
          )}

          {activeTab === 'tanya' && (
            <AssistantTab
              business={business}
              exchanges={assistant.exchanges}
              usedCardIds={usedCardIds}
              onAsk={handleAskAssistant}
              onStop={assistant.stop}
              onReset={assistant.reset}
              onAccept={handleAcceptProposal}
              onOpenOrders={() => setActiveTab('pesanan')}
            />
          )}

          {activeTab === 'pesanan' && (
            <OrdersTab
              orders={provinceOrders}
              accentHex={activeProvince.accentHex}
              isDispatchingId={isDispatchingId}
              onApprovePO={handleApproveAndSendPO}
              onDismissPO={handleDismissPO}
            />
          )}

          {activeTab === 'simulasi' && (
            <SimulationTab
              province={activeProvince}
              isRunningAgent={isRunningAgent}
              activeScenario={activeScenario}
              lastEngineSource={lastEngineSource}
              lastToolTraces={lastToolTraces}
              onSwitchProvince={(pid) => handleSelectProvince(pid)}
              onRunScenario={handleRunScenario}
              onResetProvinceData={handleResetProvinceData}
            />
          )}
        </main>

        {/* Toast Feedback */}
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed ${
              activeTab === 'tanya' ? 'bottom-[152px]' : 'bottom-20'
            } left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-[420px] rounded-xl border border-lime/40 bg-coal/95 backdrop-blur-md px-4 py-2.5 text-xs font-medium text-white shadow-xl text-center`}
          >
            {toastMessage}
          </div>
        )}

        {/* Fixed 5-Tab Bottom Navigation Bar */}
        <nav
          aria-label="Navigasi utama"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 z-40 w-full max-w-[460px] bg-black/95 backdrop-blur-md border-t border-white/10"
        >
          <div className="grid grid-cols-5 h-[64px] items-center">
            {(
              [
                { id: 'beranda', label: 'Beranda', icon: Home },
                { id: 'stok', label: 'Stok & Resep', icon: PackageCheck },
                { id: 'tanya', label: 'Tanya', icon: MessageCircleQuestionMark },
                {
                  id: 'pesanan',
                  label: 'Pesanan (PO)',
                  icon: ClipboardList,
                  badge: pendingPOs.length,
                },
                { id: 'simulasi', label: 'Simulasi', icon: Sparkles },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className="relative h-full min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors"
                >
                  <div className="relative">
                    <Icon
                      className="w-5 h-5 transition-colors"
                      style={{
                        color: isActive ? '#E1FB15' : 'rgba(255, 255, 255, 0.6)',
                      }}
                    />
                    {'badge' in tab && tab.badge > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-lime text-black text-[10px] font-mono-num font-bold flex items-center justify-center">
                        {tab.badge}
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[10px] font-medium whitespace-nowrap ${
                      isActive ? 'text-lime' : 'text-white/60'
                    }`}
                  >
                    {tab.label}
                  </span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-8 rounded-full"
                      style={{ backgroundColor: activeProvince.accentHex }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Location & Province Sheet */}
      <LocationSheet
        isOpen={isLocationOpen}
        activeProvinceId={provinceId}
        detectedNote={detectedLocationNote}
        onSelectProvince={handleSelectProvince}
        onClose={() => setIsLocationOpen(false)}
      />

      {/* Proactive Human-in-the-Loop Popup Modal */}
      <ProactiveAlertModal
        alert={activeAlert}
        po={activeAlertPO}
        isDispatching={Boolean(isDispatchingId)}
        onDismiss={handleDismissPO}
        onApproveAndSend={handleApproveAndSendPO}
        onClose={() => setActiveAlert(null)}
      />
    </div>
  );
}
