/** The mean of a square around a pixel reaches this part of the image's longer side. */
const REACH = 1 / 5;

/**
 * Turns RGBA pixels into grey ones and takes shadows and coloured grounds out: every pixel is
 * compared with the mean around it. Text stays lighter or darker than its ground.
 */
export function evenLight(pixels: Uint8ClampedArray, width: number, height: number): void {
  const grey = new Float32Array(width * height);
  // Sums of everything above and left of a pixel, so that any mean takes four look-ups.
  const row = width + 1;
  const sums = new Float64Array(row * (height + 1));
  for (let y = 0; y < height; y++) {
    let sum = 0;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      grey[i] = 0.299 * pixels[4 * i] + 0.587 * pixels[4 * i + 1] + 0.114 * pixels[4 * i + 2];
      sum += grey[i];
      sums[(y + 1) * row + x + 1] = sums[y * row + x + 1] + sum;
    }
  }
  const reach = Math.max(1, Math.round(Math.max(width, height) * REACH));
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - reach);
    const bottom = Math.min(height, y + reach + 1);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - reach);
      const right = Math.min(width, x + reach + 1);
      const sum =
        sums[bottom * row + right] -
        sums[top * row + right] -
        sums[bottom * row + left] +
        sums[top * row + left];
      const mean = sum / ((right - left) * (bottom - top));
      const i = y * width + x;
      // Dark places have less contrast.
      const value = 150 + (grey[i] - mean) * (mean > 110 ? 1.2 : 2);
      pixels[4 * i] = pixels[4 * i + 1] = pixels[4 * i + 2] = value;
    }
  }
}
