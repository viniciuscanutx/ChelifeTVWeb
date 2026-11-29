const SAMPLE_WIDTH = 32;
const SAMPLE_HEIGHT = 18;
const MIN_LIGHTNESS = 0.14;
const MAX_LIGHTNESS = 0.26;
const MAX_SATURATION = 0.8;

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const lightness = (max + min) / 2;
  if (max === min) return [0, 0, lightness];

  const delta = max - min;
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  const hue =
    max === rn ? (gn - bn) / delta + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / delta + 2 : (rn - gn) / delta + 4;
  return [hue * 60, saturation, lightness];
}

function loadCorsImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

// Média ponderada pela saturação: tons vivos pesam mais que cinza e preto
function averageColor(data: Uint8ClampedArray): [number, number, number] {
  let [r, g, b, total] = [0, 0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    const [, saturation, lightness] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    const weight = 0.15 + saturation * (1 - Math.abs(lightness - 0.5) * 2);
    r += data[i] * weight;
    g += data[i + 1] * weight;
    b += data[i + 2] * weight;
    total += weight;
  }
  return [r / total, g / total, b / total];
}

// Cor escura da imagem para o fundo da página; null se o CORS bloquear a leitura
export async function extractImageTint(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  try {
    const image = await loadCorsImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = SAMPLE_WIDTH;
    canvas.height = SAMPLE_HEIGHT;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;

    context.drawImage(image, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    const [r, g, b] = averageColor(context.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data);
    const [hue, saturation, lightness] = rgbToHsl(r, g, b);
    const tintLightness = Math.min(MAX_LIGHTNESS, Math.max(MIN_LIGHTNESS, lightness * 0.6));
    const tintSaturation = Math.min(MAX_SATURATION, saturation * 1.1);

    return `hsl(${Math.round(hue)} ${Math.round(tintSaturation * 100)}% ${Math.round(tintLightness * 100)}%)`;
  } catch {
    return null;
  }
}
