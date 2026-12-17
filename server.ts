import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  FunctionDeclaration,
  GoogleGenAI,
  Type,
} from '@google/genai';
import { PROVINCE_CONFIGS } from './src/data/provinces';
import {
  AgentScenario,
  AgentToolTrace,
  Ingredient,
  POItem,
  ProactiveAlert,
  ProvinceId,
  PurchaseOrder,
} from './src/types/stockpilot';
import {
  calculateProcurementQty,
  formatDecimalID,
  formatRupiah,
  matchProvinceByCoords,
  rankSuppliersForIngredient,
  simulateDynamicBEP,
} from './src/utils/calculations';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const agentFunctionDeclarations: FunctionDeclaration[] = [
  {
    name: 'detectLocationAndSuppliers',
    description:
      'Mendeteksi provinsi aktif dan memeringkat pemasok terbaik di daerah tersebut berdasarkan harga terendah, ongkos kirim, jarak, dan ketersediaan stok.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        provinceId: {
          type: Type.STRING,
          description: 'ID provinsi: jawa-barat, di-yogyakarta, atau sumatera-barat.',
        },
        focusIngredientId: {
          type: Type.STRING,
          description: 'ID bahan baku prioritas untuk pemeringkatan pemasok.',
        },
      },
      required: ['provinceId'],
    },
  },
  {
    name: 'fetchMarketPrices',
    description:
      'Mengambil harga pasar harian terkini dan persentase perubahan harga dibandingkan hari sebelumnya.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        provinceId: {
          type: Type.STRING,
          description: 'ID provinsi aktif.',
        },
        scenario: {
          type: Type.STRING,
          description: 'Skenario simulasi pasar yang dijalankan.',
        },
      },
      required: ['provinceId', 'scenario'],
    },
  },
  {
    name: 'calculateProcurementQty',
    description:
      'Menghitung kuantitas belanja presisi menggunakan rumus deterministik (prediksiPorsi * takaran + safetyStock - sisaStok) dan menurunkan safety stock otomatis jika harga naik >25%.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        ingredientId: {
          type: Type.STRING,
          description: 'ID bahan baku yang dihitung.',
        },
      },
      required: ['ingredientId'],
    },
  },
  {
    name: 'simulateDynamicBEP',
    description:
      'Menghitung ulang HPP terbaru seluruh menu dan titik impas (BEP porsi & rupiah) sebelum vs sesudah perubahan harga.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        provinceId: {
          type: Type.STRING,
          description: 'ID provinsi aktif.',
        },
      },
      required: ['provinceId'],
    },
  },
  {
    name: 'createDraftPOAndAlert',
    description:
      'Menyusun draf Purchase Order (Menunggu Persetujuan) ke pemasok alternatif terbaik dan menyiapkan peringatan proaktif untuk pemilik usaha.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        riskBadge: {
          type: Type.STRING,
          description: 'Label risiko singkat dalam Bahasa Indonesia.',
        },
        title: {
          type: Type.STRING,
          description: 'Judul peringatan singkat untuk modal proaktif.',
        },
        reasoning: {
          type: Type.STRING,
          description: 'Penjelasan ringkas penalaran agen dan penghematan solusi dalam Bahasa Indonesia.',
        },
      },
      required: ['riskBadge', 'title', 'reasoning'],
    },
  },
];

interface ScenarioExecutionContext {
  provinceId: ProvinceId;
  scenario: AgentScenario;
  updatedIngredients: Ingredient[];
  bepBefore: number;
  bepAfter: number;
  bepRevenueAfter: number;
  poDraft: PurchaseOrder;
  alert: ProactiveAlert;
  traces: AgentToolTrace[];
}

function nowTimeStr(): string {
  return new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function applyScenarioMutations(
  baseIngredients: Ingredient[],
  scenario: AgentScenario
): Ingredient[] {
  const cloned: Ingredient[] = JSON.parse(JSON.stringify(baseIngredients));

  if (scenario === 'chili_spike_30') {
    return cloned.map((ing) => {
      if (ing.id !== 'cabai-rawit') return ing;
      const newMarketPrice = Math.round(ing.previousMarketPrice * 1.3);
      const bestQuote = Math.round(newMarketPrice * 0.94);
      const updatedQuotes = { ...ing.supplierQuotes };
      Object.keys(updatedQuotes).forEach((sid) => {
        if (sid === ing.bestSupplierId) {
          updatedQuotes[sid] = bestQuote;
        } else if (sid.includes('agen-lama')) {
          updatedQuotes[sid] = Math.round(newMarketPrice * 1.07);
        } else {
          updatedQuotes[sid] = Math.round(newMarketPrice * 1.01);
        }
      });
      return {
        ...ing,
        marketPrice: newMarketPrice,
        regularPrice: Math.round(newMarketPrice * 1.07),
        priceChangePct: 30.0,
        safetyStock: Number((ing.baseSafetyStock * 0.5).toFixed(2)),
        supplierQuotes: updatedQuotes,
      };
    });
  }

  if (scenario === 'chicken_critical_stock') {
    return cloned.map((ing) => {
      if (ing.id !== 'dada-ayam') return ing;
      const newMarketPrice = Math.round(ing.previousMarketPrice * 1.12);
      const bestQuote = Math.round(newMarketPrice * 0.95);
      const updatedQuotes = { ...ing.supplierQuotes };
      Object.keys(updatedQuotes).forEach((sid) => {
        if (sid === ing.bestSupplierId) {
          updatedQuotes[sid] = bestQuote;
        } else if (sid.includes('agen-lama')) {
          updatedQuotes[sid] = Math.round(newMarketPrice * 1.08);
        } else {
          updatedQuotes[sid] = Math.round(newMarketPrice * 1.02);
        }
      });
      return {
        ...ing,
        currentStock: 1.5,
        marketPrice: newMarketPrice,
        regularPrice: Math.round(newMarketPrice * 1.08),
        priceChangePct: 12.0,
        supplierQuotes: updatedQuotes,
      };
    });
  }

  if (scenario === 'closing_audit_2100') {
    return cloned.map((ing) => {
      if (ing.id === 'dada-ayam') {
        return { ...ing, currentStock: 2.1, priceChangePct: 4.5, marketPrice: Math.round(ing.previousMarketPrice * 1.045) };
      }
      if (ing.id === 'cabai-rawit') {
        return { ...ing, currentStock: 1.1, priceChangePct: 14.0, marketPrice: Math.round(ing.previousMarketPrice * 1.14) };
      }
      if (ing.id === 'minyak-goreng') {
        return { ...ing, currentStock: 3.2, priceChangePct: 2.8, marketPrice: Math.round(ing.previousMarketPrice * 1.028) };
      }
      return ing;
    });
  }

  return cloned;
}

function buildDeterministicContext(
  provinceId: ProvinceId,
  scenario: AgentScenario,
  currentIngredients?: Ingredient[]
): ScenarioExecutionContext {
  const province = PROVINCE_CONFIGS[provinceId] ?? PROVINCE_CONFIGS['jawa-barat'];
  const baseIngredients = currentIngredients?.length
    ? currentIngredients
    : province.ingredients;

  const bepBeforeResult = simulateDynamicBEP(province, baseIngredients);
  const updatedIngredients = applyScenarioMutations(baseIngredients, scenario);
  const bepAfterResult = simulateDynamicBEP(province, updatedIngredients);

  const focusIngredientId =
    scenario === 'chili_spike_30'
      ? 'cabai-rawit'
      : scenario === 'chicken_critical_stock'
      ? 'dada-ayam'
      : 'dada-ayam';

  const focusIng =
    updatedIngredients.find((i) => i.id === focusIngredientId) ?? updatedIngredients[0];

  const rankedSuppliers = rankSuppliersForIngredient(
    province.suppliers,
    focusIng,
    12
  );
  const topSupplier = rankedSuppliers[0];
  const regularSupplier =
    province.suppliers.find((s) => s.isRegular) ??
    rankedSuppliers[rankedSuppliers.length - 1].supplier;

  const poItems: POItem[] = [];

  if (scenario === 'closing_audit_2100') {
    updatedIngredients.forEach((ing) => {
      const calc = calculateProcurementQty(
        ing.tomorrowPredictedPortions,
        ing.recipeUsagePerPortion,
        ing.baseSafetyStock,
        ing.currentStock,
        ing.priceChangePct
      );
      if (calc.qtyToBuy > 0) {
        const unitPrice = ing.supplierQuotes[topSupplier.supplier.id] ?? ing.marketPrice;
        poItems.push({
          ingredientId: ing.id,
          name: ing.name,
          qty: calc.qtyToBuy,
          unit: ing.unit,
          unitPrice,
          subtotal: Math.round(calc.qtyToBuy * unitPrice),
          note: calc.safetyReduced
            ? 'Safety stock dikurangi 50% (harga naik >25%)'
            : undefined,
        });
      }
    });
  } else {
    const calc = calculateProcurementQty(
      focusIng.tomorrowPredictedPortions,
      focusIng.recipeUsagePerPortion,
      focusIng.baseSafetyStock,
      focusIng.currentStock,
      focusIng.priceChangePct
    );
    const qty = Math.max(1, calc.qtyToBuy);
    const unitPrice = topSupplier.unitPrice;
    poItems.push({
      ingredientId: focusIng.id,
      name: focusIng.name,
      qty,
      unit: focusIng.unit,
      unitPrice,
      subtotal: Math.round(qty * unitPrice),
      note: calc.safetyReduced
        ? 'Buffer stok pengaman diturunkan 50% agar modal tidak tertahan'
        : 'Kebutuhan besok + stok pengaman penuh',
    });

    if (scenario === 'chicken_critical_stock') {
      const oilIng = updatedIngredients.find((i) => i.id === 'minyak-goreng');
      if (oilIng) {
        const oilCalc = calculateProcurementQty(
          oilIng.tomorrowPredictedPortions,
          oilIng.recipeUsagePerPortion,
          oilIng.baseSafetyStock,
          oilIng.currentStock,
          oilIng.priceChangePct
        );
        if (oilCalc.qtyToBuy > 0) {
          const oilPrice =
            oilIng.supplierQuotes[topSupplier.supplier.id] ?? oilIng.marketPrice;
          poItems.push({
            ingredientId: oilIng.id,
            name: oilIng.name,
            qty: oilCalc.qtyToBuy,
            unit: oilIng.unit,
            unitPrice: oilPrice,
            subtotal: Math.round(oilCalc.qtyToBuy * oilPrice),
          });
        }
      }
    }
  }

  const itemsTotal = poItems.reduce((sum, item) => sum + item.subtotal, 0);
  const totalAmount = itemsTotal + topSupplier.supplier.shippingCost;

  const regularComparisonTotal =
    poItems.reduce((sum, item) => {
      const ing = updatedIngredients.find((i) => i.id === item.ingredientId);
      const regQuote =
        ing?.supplierQuotes[regularSupplier.id] ??
        Math.round(item.unitPrice * 1.09);
      return sum + Math.round(item.qty * regQuote);
    }, 0) + regularSupplier.shippingCost;

  const savingsAmount = Math.max(12000, regularComparisonTotal - totalAmount);

  const defaultReasoning =
    scenario === 'chili_spike_30'
      ? `Harga ${focusIng.name} di ${province.name} melonjak +30% ke ${formatRupiah(
          focusIng.marketPrice
        )}/${focusIng.unit}, menggeser BEP dari ${bepBeforeResult.bepPortions} menjadi ${
          bepAfterResult.bepPortions
        } porsi/hari. Agen otomatis menurunkan safety stock 50% menjadi ${formatDecimalID(
          focusIng.safetyStock
        )} ${focusIng.unit} dan mengalihkan belanja ${formatDecimalID(
          poItems[0].qty
        )} ${focusIng.unit} ke ${topSupplier.supplier.name} (${
          topSupplier.supplier.city
        }) sehingga hemat ${formatRupiah(savingsAmount)}.`
      : scenario === 'chicken_critical_stock'
      ? `Sisa stok ${focusIng.name} tinggal 1,5 kg (di bawah batas aman ${formatDecimalID(
          focusIng.baseSafetyStock
        )} kg) sementara kebutuhan besok ${formatDecimalID(
          poItems[0].qty
        )} kg. Agen menyiapkan pengadaan darurat melalui ${
          topSupplier.supplier.name
        } (${topSupplier.supplier.city}) dengan estimasi hemat ${formatRupiah(
          savingsAmount
        )} dibanding pemasok reguler.`
      : `Audit tutup toko pukul 21.00 WIB selesai untuk ${province.businessName}. Terdeteksi ${poItems.length} bahan baku perlu restok besok pagi agar operasional ${province.branchSummary} aman. Pembelian dikonsolidasikan ke ${topSupplier.supplier.name} untuk menjaga margin tetap optimal.`;

  const riskBadge =
    scenario === 'chili_spike_30'
      ? 'Lonjakan Harga +30%'
      : scenario === 'chicken_critical_stock'
      ? 'Stok Kritis 1,5 kg'
      : 'Audit Tutup Toko 21.00';

  const triggerTitle =
    scenario === 'chili_spike_30'
      ? `Cabai Rawit Merah Naik 30% di ${province.name}`
      : scenario === 'chicken_critical_stock'
      ? `Stok Dada Ayam Kritis (Sisa 1,5 kg)`
      : `Draf PO Restok Harian Besok Pagi`;

  const poId = `po-${Date.now()}`;
  const poNumber = `PO-${province.shortLabel.toUpperCase()}-${String(
    Math.floor(1000 + Math.random() * 9000)
  )}`;

  const traces: AgentToolTrace[] = [
    {
      toolName: 'detectLocationAndSuppliers',
      summary: `Provinsi ${province.name} · Pemasok #1: ${topSupplier.supplier.name} (${topSupplier.supplier.city})`,
      timestamp: nowTimeStr(),
    },
    {
      toolName: 'fetchMarketPrices',
      summary: `Harga pasar ${focusIng.name}: ${formatRupiah(focusIng.marketPrice)}/${focusIng.unit} (${
        focusIng.priceChangePct >= 0 ? '+' : ''
      }${focusIng.priceChangePct}%)`,
      timestamp: nowTimeStr(),
    },
    {
      toolName: 'calculateProcurementQty',
      summary: `Rekomendasi beli ${poItems
        .map((it) => `${it.name} ${formatDecimalID(it.qty)} ${it.unit}`)
        .slice(0, 2)
        .join(', ')}`,
      timestamp: nowTimeStr(),
    },
    {
      toolName: 'simulateDynamicBEP',
      summary: `BEP harian: ${bepBeforeResult.bepPortions} → ${bepAfterResult.bepPortions} porsi (${formatRupiah(
        bepAfterResult.bepRevenue
      )})`,
      timestamp: nowTimeStr(),
    },
    {
      toolName: 'createDraftPOAndAlert',
      summary: `Draf ${poNumber} disiapkan (Menunggu Persetujuan Pemilik)`,
      timestamp: nowTimeStr(),
    },
  ];

  const poDraft: PurchaseOrder = {
    id: poId,
    poNumber,
    createdAt: new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WIB',
    provinceId,
    supplierId: topSupplier.supplier.id,
    supplierName: topSupplier.supplier.name,
    supplierCity: topSupplier.supplier.city,
    supplierPhone: topSupplier.supplier.phone,
    items: poItems,
    shippingCost: topSupplier.supplier.shippingCost,
    totalAmount,
    status: 'Menunggu Persetujuan',
    triggerTitle,
    riskBadge,
    agentReasoning: defaultReasoning,
    bepBefore: bepBeforeResult.bepPortions,
    bepAfter: bepAfterResult.bepPortions,
    savingsAmount,
  };

  const alert: ProactiveAlert = {
    id: `alert-${Date.now()}`,
    poId,
    riskBadge,
    title: triggerTitle,
    bepBefore: bepBeforeResult.bepPortions,
    bepAfter: bepAfterResult.bepPortions,
    bepRevenueAfter: bepAfterResult.bepRevenue,
    recommendedSupplier: topSupplier.supplier.name,
    supplierCity: topSupplier.supplier.city,
    savingsAmount,
    reasoning: defaultReasoning,
    engineSource: 'Smart Local Engine',
    toolTraces: traces,
  };

  return {
    provinceId,
    scenario,
    updatedIngredients,
    bepBefore: bepBeforeResult.bepPortions,
    bepAfter: bepAfterResult.bepPortions,
    bepRevenueAfter: bepAfterResult.bepRevenue,
    poDraft,
    alert,
    traces,
  };
}

async function runGeminiOrchestration(
  ctx: ScenarioExecutionContext
): Promise<{
  reasoning: string;
  title?: string;
  riskBadge?: string;
  usedGemini: boolean;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      reasoning: ctx.alert.reasoning,
      usedGemini: false,
    };
  }

  const province = PROVINCE_CONFIGS[ctx.provinceId];
  const prompt = `Jalankan analisis pengadaan otonom untuk usaha kuliner "${province.businessName}" di provinsi ${province.name}.
Skenario aktif: ${ctx.scenario}.
Panggil tools yang diperlukan secara berurutan (detectLocationAndSuppliers, fetchMarketPrices, calculateProcurementQty, simulateDynamicBEP, lalu createDraftPOAndAlert) agar menghasilkan draf PO yang hemat modal dan menjaga BEP.
Pastikan reasoning dalam Bahasa Indonesia yang ringkas, lugas, dan menyebut angka pasti.`;

  try {
    const contents: Array<Record<string, unknown>> = [
      { role: 'user', parts: [{ text: prompt }] },
    ];

    let capturedTitle: string | undefined;
    let capturedRisk: string | undefined;
    let capturedReasoning: string | undefined;

    for (let step = 0; step < 3; step++) {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: contents as never,
        config: {
          systemInstruction:
            'Anda adalah StockPilot AI, agen pengadaan otonom dan penjaga margin UMKM kuliner Indonesia. Anda wajib memanggil tools yang tersedia untuk memvalidasi angka, lalu menyimpulkan rekomendasi dalam Bahasa Indonesia yang natural dan ringkas (maksimal 3 kalimat). Jangan pernah mengarang angka di luar hasil tool.',
          tools: [{ functionDeclarations: agentFunctionDeclarations }],
        },
      });

      const candidateContent = response.candidates?.[0]?.content;
      const functionCalls = response.functionCalls;

      if (candidateContent) {
        contents.push(candidateContent as unknown as Record<string, unknown>);
      }

      if (!functionCalls || functionCalls.length === 0) {
        if (response.text && response.text.trim().length > 20) {
          capturedReasoning = response.text.trim();
        }
        break;
      }

      const functionResponses = functionCalls.map((fc) => {
        let resultObj: Record<string, unknown> = {};

        if (fc.name === 'detectLocationAndSuppliers') {
          resultObj = {
            province: province.name,
            businessName: province.businessName,
            topSupplier: ctx.poDraft.supplierName,
            city: ctx.poDraft.supplierCity,
            shippingCost: ctx.poDraft.shippingCost,
          };
        } else if (fc.name === 'fetchMarketPrices') {
          resultObj = {
            items: ctx.updatedIngredients.map((i) => ({
              id: i.id,
              name: i.name,
              marketPrice: i.marketPrice,
              priceChangePct: i.priceChangePct,
            })),
          };
        } else if (fc.name === 'calculateProcurementQty') {
          resultObj = {
            poItems: ctx.poDraft.items,
            totalAmount: ctx.poDraft.totalAmount,
          };
        } else if (fc.name === 'simulateDynamicBEP') {
          resultObj = {
            bepBefore: ctx.bepBefore,
            bepAfter: ctx.bepAfter,
            bepRevenueAfter: ctx.bepRevenueAfter,
          };
        } else if (fc.name === 'createDraftPOAndAlert') {
          const args = (fc.args ?? {}) as Record<string, string>;
          if (args.title) capturedTitle = args.title;
          if (args.riskBadge) capturedRisk = args.riskBadge;
          if (args.reasoning) capturedReasoning = args.reasoning;
          resultObj = {
            poNumber: ctx.poDraft.poNumber,
            status: 'Menunggu Persetujuan',
            savingsAmount: ctx.poDraft.savingsAmount,
          };
        }

        return {
          functionResponse: {
            id: fc.id,
            name: fc.name,
            response: resultObj,
          },
        };
      });

      contents.push({
        role: 'user',
        parts: functionResponses,
      });
    }

    return {
      reasoning: capturedReasoning || ctx.alert.reasoning,
      title: capturedTitle,
      riskBadge: capturedRisk,
      usedGemini: true,
    };
  } catch (err) {
    console.warn('Gemini fallback engaged:', err instanceof Error ? err.message : err);
    return {
      reasoning: ctx.alert.reasoning,
      usedGemini: false,
    };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      geminiConfigured: Boolean(getGeminiClient()),
    });
  });

  app.post('/api/location/detect', (req, res) => {
    const { lat, lng } = req.body as { lat?: number; lng?: number };
    if (typeof lat !== 'number' || typeof lng !== 'number') {
      res.status(400).json({ error: 'Koordinat lat/lng tidak valid.' });
      return;
    }
    const matched = matchProvinceByCoords(lat, lng);
    const province = PROVINCE_CONFIGS[matched.provinceId];
    res.json({
      provinceId: matched.provinceId,
      provinceName: province.name,
      distanceKm: matched.distanceKm,
      businessName: province.businessName,
    });
  });

  app.post('/api/agent/run', async (req, res) => {
    const { provinceId = 'jawa-barat', scenario = 'chili_spike_30', currentIngredients } =
      req.body as {
        provinceId?: ProvinceId;
        scenario?: AgentScenario;
        currentIngredients?: Ingredient[];
      };

    if (!PROVINCE_CONFIGS[provinceId]) {
      res.status(400).json({ error: 'Provinsi tidak dikenali.' });
      return;
    }

    const ctx = buildDeterministicContext(provinceId, scenario, currentIngredients);
    const geminiOutput = await runGeminiOrchestration(ctx);

    ctx.alert.reasoning = geminiOutput.reasoning;
    ctx.poDraft.agentReasoning = geminiOutput.reasoning;
    if (geminiOutput.title) {
      ctx.alert.title = geminiOutput.title;
      ctx.poDraft.triggerTitle = geminiOutput.title;
    }
    if (geminiOutput.riskBadge) {
      ctx.alert.riskBadge = geminiOutput.riskBadge;
      ctx.poDraft.riskBadge = geminiOutput.riskBadge;
    }
    ctx.alert.engineSource = geminiOutput.usedGemini
      ? 'Gemini AI Agent'
      : 'Smart Local Engine';

    res.json({
      updatedIngredients: ctx.updatedIngredients,
      poDraft: ctx.poDraft,
      alert: ctx.alert,
    });
  });

  app.post('/api/po/dispatch', (req, res) => {
    const { po } = req.body as { po?: PurchaseOrder };
    if (!po || !po.poNumber) {
      res.status(400).json({ error: 'Data Purchase Order tidak lengkap.' });
      return;
    }

    const itemLines = po.items
      .map(
        (it) =>
          `- ${it.name}: ${formatDecimalID(it.qty)} ${it.unit} (${formatRupiah(
            it.subtotal
          )})`
      )
      .join('\n');

    const whatsappPreview = `Halo ${po.supplierName} (${po.supplierCity}),\nKami konfirmasi pesanan ${po.poNumber}:\n${itemLines}\nOngkir: ${formatRupiah(
      po.shippingCost
    )}\nTotal: ${formatRupiah(po.totalAmount)}\nMohon kirim besok pukul 05.30 WIB. Terima kasih!`;

    res.json({
      dispatchedAt:
        new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }) + ' WIB',
      status: 'Terkirim ke Pemasok',
      whatsappPreview,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StockPilot AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
