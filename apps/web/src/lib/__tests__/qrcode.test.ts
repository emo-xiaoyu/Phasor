import { describe, expect, it } from 'vitest';
import { encodeQrMatrix, renderQrSvgPath } from '../qrcode.js';

describe('QR code encoder', () => {
  it('encodes a LAN pairing URL into a valid QR matrix with finder patterns', () => {
    const url = 'http://192.168.1.42:4318/?pair=482915';
    const matrix = encodeQrMatrix(url);
    const n = matrix.length;
    // Version 3 is 29x29 (version * 4 + 17)
    expect(n).toBe(29);

    // Top-left 7x7 finder pattern outer ring is dark
    for (let i = 0; i < 7; i += 1) {
      expect(matrix[0][i]).toBe(true);
      expect(matrix[6][i]).toBe(true);
      expect(matrix[i][0]).toBe(true);
      expect(matrix[i][6]).toBe(true);
    }
    // Center 3x3 of top-left finder is dark
    expect(matrix[3][3]).toBe(true);
    // Dark module at (size - 8, 8)
    expect(matrix[n - 8][8]).toBe(true);

    const svg = renderQrSvgPath(matrix, 4);
    expect(svg.viewBoxSize).toBe(n + 8);
    expect(svg.pathData.startsWith('M')).toBe(true);
  });
});
