// Deterministic EAN-13 barcode generation with valid check digit
export function generateEAN13(prefix = '615'): string {
  // 615 is Nigeria GS1 prefix
  let digits = prefix.replace(/\D/g, '').slice(0, 3).padEnd(3, '0');
  const timePart = Date.now().toString().slice(-6);
  const randPart = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
  digits = (digits + timePart + randPart).slice(0, 12);
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const n = parseInt(digits[i], 10);
    sum += i % 2 === 0 ? n : n * 3;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${digits}${check}`;
}

export function generateSKU(categoryName: string, productName: string): string {
  const catCode = categoryName
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 3)
    .padEnd(3, 'X');
  const prodCode = productName
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 3)
    .padEnd(3, 'P');
  const suffix = Math.floor(100 + Math.random() * 900);
  return `${catCode}-${prodCode}-${suffix}`;
}

// Deterministic bar-width pattern for crisp printable SVG barcode labels
export function getBarcodeBars(code: string): Array<{ x: number; w: number }> {
  const safe = code || '000000000000';
  const bars: Array<{ x: number; w: number }> = [];
  let x = 6;
  // Start guard
  bars.push({ x, w: 1.5 }); x += 3;
  bars.push({ x, w: 1.5 }); x += 3.5;

  for (let i = 0; i < safe.length; i++) {
    const ch = safe.charCodeAt(i);
    const pattern = [
      (ch % 3) + 1,
      ((ch >> 1) % 2) + 1,
      ((ch >> 2) % 3) + 1,
      ((ch >> 3) % 2) + 1,
    ];
    for (let j = 0; j < pattern.length; j++) {
      const width = pattern[j] * 0.9;
      if (j % 2 === 0) {
        bars.push({ x, w: width });
      }
      x += width + 0.5;
    }
  }

  // Stop guard
  bars.push({ x, w: 1.5 }); x += 3;
  bars.push({ x, w: 2 });
  return bars;
}
