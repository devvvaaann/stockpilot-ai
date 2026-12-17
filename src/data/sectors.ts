export type SectorId = 'kuliner' | 'kelontong' | 'kopi' | 'laundry';

export interface SimplePriceAlert {
  id: string;
  itemName: string;
  category: string;
  oldPrice: number;
  newPrice: number;
  changePercent: number;
  aiRecommendation: string;
  savingsText: string;
}

export interface SectorConfig {
  id: SectorId;
  label: string;
  emoji: string;
  alerts: SimplePriceAlert[];
}

export const SECTORS_DATA: SectorConfig[] = [
  {
    id: 'kuliner',
    label: 'Warung Makan',
    emoji: '🍗',
    alerts: [
      {
        id: 'k1',
        itemName: 'Cabai Rawit Merah',
        category: 'Bumbu & Sayur',
        oldPrice: 60000,
        newPrice: 78000,
        changePercent: 30,
        aiRecommendation: 'Pindah beli sementara ke Agen Pasar Induk B dan kurangi stok cadangan dari 5 kg jadi 3 kg.',
        savingsText: 'Hemat Rp6.000/kg',
      },
      {
        id: 'k2',
        itemName: 'Dada Ayam Fillet',
        category: 'Protein Utama',
        oldPrice: 44000,
        newPrice: 48500,
        changePercent: 10,
        aiRecommendation: 'Kunci harga grosir mingguan di Supplier Langganan A sebelum harga naik lagi akhir pekan.',
        savingsText: 'Hemat Rp2.500/kg',
      },
    ],
  },
  {
    id: 'kelontong',
    label: 'Warung Kelontong',
    emoji: '🏪',
    alerts: [
      {
        id: 'w1',
        itemName: 'Telur Ayam Ras',
        category: 'Sembako',
        oldPrice: 27000,
        newPrice: 31000,
        changePercent: 15,
        aiRecommendation: 'Kulakan secukupnya (maks. 2 peti) dan sesuaikan harga jual eceran +Rp500/butir atau +Rp2.000/kg.',
        savingsText: 'Margin tetap aman 12%',
      },
      {
        id: 'w2',
        itemName: 'Gula Pasir Curah',
        category: 'Sembako',
        oldPrice: 16500,
        newPrice: 18500,
        changePercent: 12,
        aiRecommendation: 'Alihkan pembelian ke Distributor Sembako C yang masih menawarkan stok harga lama.',
        savingsText: 'Hemat Rp1.500/kg',
      },
    ],
  },
  {
    id: 'kopi',
    label: 'Kopi & Minuman',
    emoji: '☕',
    alerts: [
      {
        id: 'c1',
        itemName: 'Susu UHT Full Cream',
        category: 'Bahan Minuman',
        oldPrice: 18000,
        newPrice: 20500,
        changePercent: 14,
        aiRecommendation: 'Beli sistem karton (isi 12) lewat Agen HoReCa untuk mendapatkan potongan grosir.',
        savingsText: 'Hemat Rp1.800/liter',
      },
    ],
  },
  {
    id: 'laundry',
    label: 'Laundry / Jasa',
    emoji: '🧺',
    alerts: [
      {
        id: 'l1',
        itemName: 'Detergen Cair Konsentrat',
        category: 'Operasional Cuci',
        oldPrice: 110000,
        newPrice: 125000,
        changePercent: 14,
        aiRecommendation: 'Beralih sementara ke kemasan jerigen 20L dari Supplier Kimia Lokal agar biaya per kg cucian turun.',
        savingsText: 'Hemat Rp12.000/jerigen',
      },
    ],
  },
];