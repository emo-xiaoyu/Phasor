// Self-contained ISO/IEC 18004 QR Code encoder (Byte mode, EC Level L, Versions 1-10)

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecLen - 1; j += 1) {
      rem[j] = rem[j + 1];
    }
    rem[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j += 1) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

interface VersionSpec {
  version: number;
  totalDataCodewords: number;
  ecPerBlock: number;
  blocks: Array<{ count: number; dataCodewords: number }>;
  alignmentCenters: number[];
}

// ISO/IEC 18004 Table 9 for Error Correction Level L, Versions 1..10
const VERSION_SPECS_L: VersionSpec[] = [
  {
    version: 1,
    totalDataCodewords: 19,
    ecPerBlock: 7,
    blocks: [{ count: 1, dataCodewords: 19 }],
    alignmentCenters: []
  },
  {
    version: 2,
    totalDataCodewords: 34,
    ecPerBlock: 10,
    blocks: [{ count: 1, dataCodewords: 34 }],
    alignmentCenters: [6, 18]
  },
  {
    version: 3,
    totalDataCodewords: 55,
    ecPerBlock: 15,
    blocks: [{ count: 1, dataCodewords: 55 }],
    alignmentCenters: [6, 22]
  },
  {
    version: 4,
    totalDataCodewords: 80,
    ecPerBlock: 20,
    blocks: [{ count: 1, dataCodewords: 80 }],
    alignmentCenters: [6, 26]
  },
  {
    version: 5,
    totalDataCodewords: 108,
    ecPerBlock: 26,
    blocks: [{ count: 1, dataCodewords: 108 }],
    alignmentCenters: [6, 30]
  },
  {
    version: 6,
    totalDataCodewords: 136,
    ecPerBlock: 18,
    blocks: [{ count: 2, dataCodewords: 68 }],
    alignmentCenters: [6, 34]
  },
  {
    version: 7,
    totalDataCodewords: 156,
    ecPerBlock: 20,
    blocks: [{ count: 2, dataCodewords: 78 }],
    alignmentCenters: [6, 22, 38]
  },
  {
    version: 8,
    totalDataCodewords: 194,
    ecPerBlock: 24,
    blocks: [{ count: 2, dataCodewords: 97 }],
    alignmentCenters: [6, 24, 42]
  },
  {
    version: 9,
    totalDataCodewords: 232,
    ecPerBlock: 30,
    blocks: [{ count: 2, dataCodewords: 116 }],
    alignmentCenters: [6, 26, 46]
  },
  {
    version: 10,
    totalDataCodewords: 274,
    ecPerBlock: 18,
    blocks: [
      { count: 2, dataCodewords: 68 },
      { count: 2, dataCodewords: 69 }
    ],
    alignmentCenters: [6, 28, 50]
  }
];

function selectVersion(byteLen: number): VersionSpec {
  for (const spec of VERSION_SPECS_L) {
    const countBits = spec.version <= 9 ? 8 : 16;
    const capacityBits = spec.totalDataCodewords * 8;
    const requiredBits = 4 + countBits + byteLen * 8;
    if (requiredBits <= capacityBits) {
      return spec;
    }
  }
  throw new Error('QR payload exceeds supported Version 10 capacity');
}

function encodeDataCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1);
    }
  };

  // Mode indicator: Byte (0100)
  pushBits(0b0100, 4);
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16);
  for (let i = 0; i < bytes.length; i += 1) {
    pushBits(bytes[i], 8);
  }

  const maxBits = spec.totalDataCodewords * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termLen; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const out = new Uint8Array(spec.totalDataCodewords);
  let idx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let k = 0; k < 8; k += 1) {
      b = (b << 1) | bits[i + k];
    }
    out[idx++] = b;
  }
  const padBytes = [0xec, 0x11];
  let p = 0;
  while (idx < out.length) {
    out[idx++] = padBytes[p++ % 2];
  }
  return out;
}

function interleaveBlocks(data: Uint8Array, spec: VersionSpec): Uint8Array {
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const group of spec.blocks) {
    for (let i = 0; i < group.count; i += 1) {
      const slice = data.subarray(offset, offset + group.dataCodewords);
      offset += group.dataCodewords;
      dataBlocks.push(slice);
      eccBlocks.push(rsComputeEcc(slice, spec.ecPerBlock));
    }
  }

  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  const totalLen = data.length + eccBlocks.length * spec.ecPerBlock;
  const result = new Uint8Array(totalLen);
  let pos = 0;
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const block of dataBlocks) {
      if (i < block.length) {
        result[pos++] = block[i];
      }
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const block of eccBlocks) {
      result[pos++] = block[i];
    }
  }
  return result;
}

function computeFormatBits(mask: number): number {
  // Error correction level L = 01
  const data = (0b01 << 3) | (mask & 0x7);
  let rem = data << 10;
  for (let i = 4; i >= 0; i -= 1) {
    if ((rem >>> (i + 10)) & 1) {
      rem ^= 0x537 << i;
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 5; i >= 0; i -= 1) {
    if ((rem >>> (i + 12)) & 1) {
      rem ^= 0x1f25 << i;
    }
  }
  return (version << 12) | rem;
}

function maskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function scorePenalty(modules: boolean[][]): number {
  const n = modules.length;
  let score = 0;

  // Rule 1: adjacent runs of 5+
  for (let r = 0; r < n; r += 1) {
    let runColor = modules[r][0];
    let runLen = 1;
    for (let c = 1; c < n; c += 1) {
      if (modules[r][c] === runColor) {
        runLen += 1;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runColor = modules[r][c];
        runLen = 1;
      }
    }
  }
  for (let c = 0; c < n; c += 1) {
    let runColor = modules[0][c];
    let runLen = 1;
    for (let r = 1; r < n; r += 1) {
      if (modules[r][c] === runColor) {
        runLen += 1;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runColor = modules[r][c];
        runLen = 1;
      }
    }
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  return score;
}

export function encodeQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const spec = selectVersion(bytes.length);
  const size = spec.version * 4 + 17;
  const codewords = interleaveBlocks(encodeDataCodewords(bytes, spec), spec);

  const isFunction: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const baseModules: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      baseModules[r][c] = dark;
      isFunction[r][c] = true;
    }
  };

  // Finder patterns + separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        const dark = dist !== 2 && dist !== 4;
        setFn(top + dr, left + dc, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 0; i < size; i += 1) {
    if (!isFunction[6][i]) setFn(6, i, i % 2 === 0);
    if (!isFunction[i][6]) setFn(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const centers = spec.alignmentCenters;
  for (const r of centers) {
    for (const c of centers) {
      if (isFunction[r][c]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFn(r + dr, c + dc, dist !== 1);
        }
      }
    }
  }

  // Reserve format info areas + dark module
  for (let i = 0; i <= 8; i += 1) {
    if (!isFunction[8][i]) setFn(8, i, false);
    if (!isFunction[i][8]) setFn(i, 8, false);
  }
  for (let i = 0; i < 8; i += 1) {
    if (!isFunction[8][size - 1 - i]) setFn(8, size - 1 - i, false);
    if (!isFunction[size - 1 - i][8]) setFn(size - 1 - i, 8, false);
  }
  setFn(size - 8, 8, true);

  // Version info for versions >= 7
  if (spec.version >= 7) {
    const vBits = computeVersionBits(spec.version);
    for (let i = 0; i < 18; i += 1) {
      const bit = ((vBits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFn(a, b, bit);
      setFn(b, a, bit);
    }
  }

  // Place data bits in zig-zag columns
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      const upward = ((right + 1) & 2) === 0;
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (!isFunction[r][c]) {
          let dark = false;
          if (bitIndex < totalBits) {
            dark = ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) === 1;
          }
          baseModules[r][c] = dark;
          bitIndex += 1;
        }
      }
    }
  }

  // Pick the lowest-penalty mask (0..7)
  let bestModules = baseModules;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = baseModules.map((row, r) =>
      row.map((val, c) => (isFunction[r][c] ? val : val !== maskBit(mask, r, c)))
    );

    // Apply format bits for this mask
    const fBits = computeFormatBits(mask);
    for (let i = 0; i <= 5; i += 1) candidate[8][i] = ((fBits >>> i) & 1) === 1;
    candidate[8][7] = ((fBits >>> 6) & 1) === 1;
    candidate[8][8] = ((fBits >>> 7) & 1) === 1;
    candidate[7][8] = ((fBits >>> 8) & 1) === 1;
    for (let i = 9; i < 15; i += 1) candidate[14 - i][8] = ((fBits >>> i) & 1) === 1;

    for (let i = 0; i < 8; i += 1) candidate[size - 1 - i][8] = ((fBits >>> i) & 1) === 1;
    for (let i = 8; i < 15; i += 1) candidate[8][size - 15 + i] = ((fBits >>> i) & 1) === 1;
    candidate[size - 8][8] = true;

    const score = scorePenalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestModules = candidate;
    }
  }

  return bestModules;
}

export function renderQrSvgPath(
  matrix: boolean[][],
  quietZone = 4
): {
  viewBoxSize: number;
  pathData: string;
} {
  const n = matrix.length;
  const viewBoxSize = n + quietZone * 2;
  const parts: string[] = [];
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (matrix[r][c]) {
        parts.push(`M${c + quietZone},${r + quietZone}h1v1h-1z`);
      }
    }
  }
  return { viewBoxSize, pathData: parts.join('') };
}
