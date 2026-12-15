self.onmessage = (event) => {
  const { id, operation, width, height, data, options = {} } = event.data || {};
  try {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 4_000_000) throw new Error("Image processing is limited to 4 megapixels.");
    const count = width * height;
    const source = data instanceof Uint8ClampedArray ? data : new Uint8ClampedArray(data);
    if (source.length !== count * 4) throw new Error("Pixel data does not match the declared dimensions.");

    if (operation === "gradient") {
      const mode = options.mode === "radial" ? "radial" : "linear";
      const angle = ((Number(options.angle) || 0) % 360) * Math.PI / 180;
      const cx = Math.max(0, Math.min(1, Number(options.centerX) || 0.5)) * Math.max(0, width - 1);
      const cy = Math.max(0, Math.min(1, Number(options.centerY) || 0.5)) * Math.max(0, height - 1);
      const span = Math.max(0.01, Math.min(1, Number(options.transition) || 1));
      const mask = new Uint8ClampedArray(source.length);
      const masked = new Uint8ClampedArray(source.length);
      const extent = mode === "radial" ? Math.max(1, Math.hypot(Math.max(cx, width - 1 - cx), Math.max(cy, height - 1 - cy))) : Math.max(1, Math.abs(Math.cos(angle)) * (width - 1) / 2 + Math.abs(Math.sin(angle)) * (height - 1) / 2);
      const start = Math.max(0, Math.min(1, Number(options.start) || 0));
      const end = Math.max(start + 0.001, Math.min(1, Number(options.end) || 1));
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        let t = mode === "radial" ? Math.hypot(x - cx, y - cy) / extent : 0.5 + (Math.cos(angle) * (x - (width - 1) / 2) + Math.sin(angle) * ((height - 1) / 2 - y)) / (extent * 2);
        t = Math.max(0, Math.min(1, (t - start) / (end - start)));
        const eased = Math.max(0, Math.min(1, (t - (1 - span) / 2) / span));
        const alpha = Math.round(eased * 255), i = (y * width + x) * 4;
        mask[i] = mask[i + 1] = mask[i + 2] = alpha;
        mask[i + 3] = 255;
        masked[i] = source[i]; masked[i + 1] = source[i + 1]; masked[i + 2] = source[i + 2];
        masked[i + 3] = Math.round(source[i + 3] * alpha / 255);
      }
      self.postMessage({ id, width, height, mask, masked }, [mask.buffer, masked.buffer]);
      return;
    }

    if (operation === "alpha") {
      const from = options.from === "premultiplied" ? "premultiplied" : "straight";
      const to = options.to === "premultiplied" ? "premultiplied" : "straight";
      const converted = new Uint8ClampedArray(source.length);
      const preview = new Uint8ClampedArray(source.length);
      for (let i = 0; i < source.length; i += 4) {
        const a = source[i + 3];
        if (from === to) converted.set(source.subarray(i, i + 4), i);
        else if (from === "straight") {
          converted[i] = Math.round(source[i] * a / 255);
          converted[i + 1] = Math.round(source[i + 1] * a / 255);
          converted[i + 2] = Math.round(source[i + 2] * a / 255);
          converted[i + 3] = a;
        } else {
          converted[i] = a ? Math.min(255, Math.round(source[i] * 255 / a)) : 0;
          converted[i + 1] = a ? Math.min(255, Math.round(source[i + 1] * 255 / a)) : 0;
          converted[i + 2] = a ? Math.min(255, Math.round(source[i + 2] * 255 / a)) : 0;
          converted[i + 3] = a;
        }
        if (to === "premultiplied") {
          const alpha = converted[i + 3];
          preview[i] = alpha ? Math.min(255, Math.round(converted[i] * 255 / alpha)) : 0;
          preview[i + 1] = alpha ? Math.min(255, Math.round(converted[i + 1] * 255 / alpha)) : 0;
          preview[i + 2] = alpha ? Math.min(255, Math.round(converted[i + 2] * 255 / alpha)) : 0;
          preview[i + 3] = alpha;
        } else preview.set(converted.subarray(i, i + 4), i);
      }
      self.postMessage({ id, width, height, data: converted, preview }, [converted.buffer, preview.buffer]);
      return;
    }

    if (operation === "align") {
      const other = event.data.other instanceof Uint8ClampedArray ? event.data.other : new Uint8ClampedArray(event.data.other);
      if (other.length !== source.length) throw new Error("Both images must have equal pixel dimensions.");
      const maxShift = Math.max(0, Math.min(128, Math.floor(Number(options.maxShift) || 0)));
      const sampleStep = Math.max(1, Math.ceil(Math.max(width, height) / 96));
      const scoreAt = (sx, sy) => {
        const left = Math.max(0, sx), right = Math.min(width, width + sx), top = Math.max(0, sy), bottom = Math.min(height, height + sy);
        if (right <= left || bottom <= top) return Infinity;
        let sum = 0, samples = 0;
        for (let y = top; y < bottom; y += sampleStep) for (let x = left; x < right; x += sampleStep) {
          const a = (y * width + x) * 4, b = ((y - sy) * width + x - sx) * 4;
          const la = source[a] * 0.2126 + source[a + 1] * 0.7152 + source[a + 2] * 0.0722;
          const lb = other[b] * 0.2126 + other[b + 1] * 0.7152 + other[b + 2] * 0.0722;
          sum += Math.abs(la - lb); samples++;
        }
        return samples ? sum / samples : Infinity;
      };
      let best = { x: 0, y: 0, score: scoreAt(0, 0) };
      const stride = Math.max(1, Math.ceil(maxShift / 12));
      for (let sy = -maxShift; sy <= maxShift; sy += stride) for (let sx = -maxShift; sx <= maxShift; sx += stride) {
        const score = scoreAt(sx, sy);
        if (score < best.score) best = { x: sx, y: sy, score };
      }
      const coarse = best;
      const minX = Math.max(-maxShift, coarse.x - stride), maxX = Math.min(maxShift, coarse.x + stride);
      const minY = Math.max(-maxShift, coarse.y - stride), maxY = Math.min(maxShift, coarse.y + stride);
      for (let sy = minY; sy <= maxY; sy++) for (let sx = minX; sx <= maxX; sx++) {
        const score = scoreAt(sx, sy);
        if (score < best.score) best = { x: sx, y: sy, score };
      }
      const dx = Number.isFinite(Number(options.shiftX)) ? Math.max(-maxShift, Math.min(maxShift, Math.round(Number(options.shiftX)))) : best.x;
      const dy = Number.isFinite(Number(options.shiftY)) ? Math.max(-maxShift, Math.min(maxShift, Math.round(Number(options.shiftY)))) : best.y;
      const aligned = new Uint8ClampedArray(source.length), overlay = new Uint8ClampedArray(source.length), difference = new Uint8ClampedArray(source.length);
      let errorSum = 0, compared = 0, maxDifference = 0;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4, bx = x - dx, by = y - dy;
        aligned[i + 3] = 0;
        overlay[i] = source[i]; overlay[i + 1] = source[i + 1]; overlay[i + 2] = source[i + 2]; overlay[i + 3] = source[i + 3];
        if (bx < 0 || by < 0 || bx >= width || by >= height) { difference[i + 3] = 255; continue; }
        const j = (by * width + bx) * 4;
        aligned.set(other.subarray(j, j + 4), i);
        let differenceSum = 0;
        for (let channel = 0; channel < 3; channel++) {
          const diff = Math.abs(source[i + channel] - other[j + channel]);
          differenceSum += diff; errorSum += diff; maxDifference = Math.max(maxDifference, diff);
          overlay[i + channel] = Math.round((source[i + channel] + other[j + channel]) / 2);
        }
        overlay[i + 3] = Math.max(source[i + 3], other[j + 3]);
        difference[i] = Math.min(255, differenceSum * 2); difference[i + 1] = 0; difference[i + 2] = 0; difference[i + 3] = 255;
        compared++;
      }
      self.postMessage({ id, width, height, aligned, overlay, difference, stats: { estimatedTranslationX: best.x, estimatedTranslationY: best.y, appliedTranslationX: dx, appliedTranslationY: dy, sampledMeanLuminanceDifference: Number(best.score.toFixed(3)), meanRgbDifference: compared ? Number((errorSum / (compared * 3)).toFixed(3)) : null, maxChannelDifference: maxDifference, comparedPixels: compared, method: "bounded coarse-to-fine translation search on sampled grayscale values" } }, [aligned.buffer, overlay.buffer, difference.buffer]);
      return;
    }
    throw new Error("Unsupported image operation.");
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : "Image processing failed." });
  }
};
