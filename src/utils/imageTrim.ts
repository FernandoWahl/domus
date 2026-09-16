// Recorta a margem "vazia" (fundo quase-branco ou transparente) ao redor do
// produto e recentraliza num canvas quadrado branco fixo — padroniza fotos
// vindas de fontes bem diferentes (Open Food Facts, câmera do usuário) sem
// depender de IA/serviço externo. Fundo bagunçado (não uniforme) não perde
// nada: a varredura já para na borda e a "caixa" vira a imagem inteira.
export async function trimAndCenter(
  blob: Blob,
  { boxSize = 800, threshold = 245, margin = 0.1 }: { boxSize?: number; threshold?: number; margin?: number } = {}
): Promise<Blob> {
  const img = await createImageBitmap(blob);

  const src = document.createElement('canvas');
  src.width = img.width;
  src.height = img.height;
  const sctx = src.getContext('2d')!;
  sctx.drawImage(img, 0, 0);
  const { data } = sctx.getImageData(0, 0, img.width, img.height);

  const isBg = (x: number, y: number) => {
    const i = (y * img.width + x) * 4;
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    return a < 10 || (r > threshold && g > threshold && b > threshold);
  };

  let top = 0;
  outerTop: for (; top < img.height; top++) {
    for (let x = 0; x < img.width; x++) if (!isBg(x, top)) break outerTop;
  }
  let bottom = img.height - 1;
  outerBottom: for (; bottom > top; bottom--) {
    for (let x = 0; x < img.width; x++) if (!isBg(x, bottom)) break outerBottom;
  }
  let left = 0;
  outerLeft: for (; left < img.width; left++) {
    for (let y = top; y <= bottom; y++) if (!isBg(left, y)) break outerLeft;
  }
  let right = img.width - 1;
  outerRight: for (; right > left; right--) {
    for (let y = top; y <= bottom; y++) if (!isBg(right, y)) break outerRight;
  }

  const cropW = right - left + 1;
  const cropH = bottom - top + 1;

  const out = document.createElement('canvas');
  out.width = boxSize;
  out.height = boxSize;
  const octx = out.getContext('2d')!;
  octx.fillStyle = '#fff';
  octx.fillRect(0, 0, boxSize, boxSize);

  const usable = boxSize * (1 - margin * 2);
  const scale = Math.min(usable / cropW, usable / cropH);
  const drawW = cropW * scale;
  const drawH = cropH * scale;
  octx.drawImage(src, left, top, cropW, cropH, (boxSize - drawW) / 2, (boxSize - drawH) / 2, drawW, drawH);

  return new Promise((resolve, reject) => {
    out.toBlob((result) => (result ? resolve(result) : reject(new Error('toBlob falhou'))), 'image/jpeg', 0.9);
  });
}
