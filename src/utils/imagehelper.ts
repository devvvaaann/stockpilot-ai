const KEYWORD_MAP: Record<string, string> = {
  ayam: 'raw chicken meat',
  cabai: 'red chili pepper',
  cabe: 'red chili pepper',
  beras: 'white rice grains',
  minyak: 'cooking oil bottle',
  bawang: 'garlic onion',
  telur: 'fresh chicken eggs',
  kopi: 'coffee beans cup',
  susu: 'milk bottle carton',
  gula: 'white sugar',
  gas: 'lpg gas cylinder',
  deterjen: 'laundry detergent',
  detergen: 'laundry detergent',
  sabun: 'liquid soap',
  tepung: 'wheat flour',
  teh: 'tea leaves drink',
  es: 'ice cubes',
  daging: 'fresh beef meat',
  ikan: 'fresh fish',
  sayur: 'fresh vegetables',
};

export function getItemImageUrl(itemName: string): string {
  const lower = itemName.trim().toLowerCase();
  const matched = Object.keys(KEYWORD_MAP).find((key) => lower.includes(key));
  const query = matched ? KEYWORD_MAP[matched] : lower || 'grocery store';
  return `https://loremflickr.com/400/300/${encodeURIComponent(query)}`;
}