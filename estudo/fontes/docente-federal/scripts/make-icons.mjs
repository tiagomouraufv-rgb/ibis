// Gera os ícones PNG do PWA a partir de public/icon.svg (rode com: node scripts/make-icons.mjs)
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';

const svg = await readFile(new URL('../public/icon.svg', import.meta.url));

await sharp(svg).resize(192, 192).png().toFile(new URL('../public/icon-192.png', import.meta.url).pathname);
await sharp(svg).resize(512, 512).png().toFile(new URL('../public/icon-512.png', import.meta.url).pathname);

// Versão "maskable": ícone com margem de segurança sobre fundo cheio.
const inner = await sharp(svg).resize(360, 360).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#12202B' } })
  .composite([{ input: inner, gravity: 'center' }])
  .png()
  .toFile(new URL('../public/icon-512-maskable.png', import.meta.url).pathname);

console.log('Ícones gerados em public/.');
