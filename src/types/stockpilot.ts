export type ProvinceId = 'jawa-barat' | 'di-yogyakarta' | 'sumatera-barat';

export type AgentScenario =
  | 'chili_spike_30'
  | 'chicken_critical_stock'
  | 'closing_audit_2100'
  | 'location_sync';

export type FilterCategory =
  | 'Semua'
  | 'Stok Kritis'
  | 'Harga Pasar'
  | 'Pemasok Terbaik'
  | 'BEP Menu';

export type NavTab = 'beranda' | 'stok' | 'tanya' | 'pesanan' | 'simulasi';

export interface Supplier {
  id: string;
  name: string;
  city: string;
  district: string;
  phone: string;
  distanceKm: number;
  shippingCost: number;
  stockAvailability: 'Tersedia Penuh' | 'Terbatas' | 'Siap Antar Pagi';
  rating: number;
  priceMultiplier: number; // relative to base market quote
  specialty: string;
  isRegular?: boolean;
}

export interface Ingredient {
  id: string;
  name: string;
  localAlias: string;
  unit: 'kg' | 'liter';
  imageUrl: string;
  currentStock: number;
  maxCapacity: number;
  safetyStock: number;
  baseSafetyStock: number;
  recipeUsagePerPortion: number; // average usage across primary portions
  tomorrowPredictedPortions: number;
  regularPrice: number;
  marketPrice: number;
  previousMarketPrice: number;
  priceChangePct: number;
  bestSupplierId: string;
  supplierQuotes: Record<string, number>; // supplierId -> unit price
}

export interface RecipeIngredientUsage {
  ingredientId: string;
  qtyPerPortion: number;
}

export interface MenuRecipe {
  id: string;
  name: string;
  localTag: string;
  sellingPrice: number;
  otherOverheadPerPortion: number; // packaging, gas, seasoning
  estimatedDailyPortions: number;
  ingredients: RecipeIngredientUsage[];
}

export interface ProvinceConfig {
  id: ProvinceId;
  name: string;
  shortLabel: string;
  businessName: string;
  branchSummary: string;
  ownerGreeting: string;
  localCulinaryNote: string;
  motifType: 'mega-mendung' | 'kawung' | 'songket';
  accentHex: string;
  accentLightHex: string;
  accentBgClass: string;
  coordinates: {
    lat: number;
    lng: number;
  };
  dailyFixedCost: number; // Sewa, listrik, gaji harian karyawan
  yesterdayMarginPct: number;
  suppliers: Supplier[];
  ingredients: Ingredient[];
  menus: MenuRecipe[];
}

export interface POItem {
  ingredientId: string;
  name: string;
  qty: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
  note?: string;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  createdAt: string;
  provinceId: ProvinceId;
  supplierId: string;
  supplierName: string;
  supplierCity: string;
  supplierPhone: string;
  items: POItem[];
  shippingCost: number;
  totalAmount: number;
  status: 'Menunggu Persetujuan' | 'Terkirim ke Pemasok' | 'Diabaikan';
  triggerTitle: string;
  riskBadge: string;
  agentReasoning: string;
  bepBefore: number;
  bepAfter: number;
  savingsAmount: number;
  whatsappPreview?: string;
  dispatchedAt?: string;
}

export interface AgentToolTrace {
  toolName: string;
  summary: string;
  timestamp: string;
}

export interface ProactiveAlert {
  id: string;
  poId: string;
  riskBadge: string;
  title: string;
  bepBefore: number;
  bepAfter: number;
  bepRevenueAfter: number;
  recommendedSupplier: string;
  supplierCity: string;
  savingsAmount: number;
  reasoning: string;
  engineSource: 'Gemini AI Agent' | 'Smart Local Engine';
  toolTraces: AgentToolTrace[];
}
