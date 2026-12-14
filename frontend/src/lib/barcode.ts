// Standard Code 128B module width patterns (indices 0..106)
const CODE128_PATTERNS: string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

export interface BarcodeBars {
  bars: Array<{ x: number; width: number }>;
  totalWidth: number;
  encodedText: string;
}

export function encodeCode128B(input: string): BarcodeBars {
  const sanitized = input.replace(/[^\x20-\x7E]/g, '') || '000000';
  const startCode = 104; // Start Code B
  const codes: number[] = [startCode];
  let checksum = startCode;

  for (let i = 0; i < sanitized.length; i++) {
    const charCode = sanitized.charCodeAt(i) - 32;
    codes.push(charCode);
    checksum += charCode * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(106); // Stop

  const bars: Array<{ x: number; width: number }> = [];
  let cursor = 10; // Quiet zone left

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code] || CODE128_PATTERNS[0];
    for (let j = 0; j < pattern.length; j++) {
      const w = Number(pattern[j]);
      if (j % 2 === 0) {
        bars.push({ x: cursor, width: w });
      }
      cursor += w;
    }
  }

  const totalWidth = cursor + 10; // Quiet zone right
  return { bars, totalWidth, encodedText: sanitized };
}
