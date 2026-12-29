// Descobre tipo e tamanho lendo os próprios bytes. O que o navegador diz sobre o arquivo não conta.
export function medir(b) {
  if (b.length < 32) return null;
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const t = b.toString('latin1', 12, 16);
    if (t === 'VP8X') return { tipo: 'image/webp', l: b.readUIntLE(24, 3) + 1, a: b.readUIntLE(27, 3) + 1 };
    if (t === 'VP8 ') return { tipo: 'image/webp', l: b.readUInt16LE(26) & 0x3fff, a: b.readUInt16LE(28) & 0x3fff };
    if (t === 'VP8L') { const n = b.readUInt32LE(21); return { tipo: 'image/webp', l: (n & 0x3fff) + 1, a: ((n >>> 14) & 0x3fff) + 1 }; }
    return null;
  }
  if (b.readUInt32BE(0) === 0x89504e47) return { tipo: 'image/png', l: b.readUInt32BE(16), a: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { tipo: 'image/jpeg', l: b.readUInt16BE(i + 7), a: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}
