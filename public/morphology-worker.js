/* Local bounded worker for binary image morphology. */
self.onmessage = (event) => {
  const { buffer, width, height, threshold, kernel, operation, iterations } = event.data;
  const pixels = new Uint8ClampedArray(buffer);
  const length = width * height;
  if (!Number.isSafeInteger(length) || length < 1 || length > 2_000_000 || pixels.length !== length * 4) {
    self.postMessage({ error: "Image dimensions exceed the morphology worker limit." });
    return;
  }
  if (![3, 5, 7].includes(kernel) || !Number.isInteger(iterations) || iterations < 1 || iterations > 3 || !["erode", "dilate", "open", "close"].includes(operation) || !Number.isFinite(threshold) || threshold < 1 || threshold > 254) {
    self.postMessage({ error: "Morphology parameters are outside the supported limits." });
    return;
  }

  const luminance = new Uint8Array(length);
  for (let i = 0, p = 0; i < length; i++, p += 4) {
    luminance[i] = pixels[p + 3] === 0 ? 0 : (pixels[p] * 299 + pixels[p + 1] * 587 + pixels[p + 2] * 114) / 1000 >= threshold ? 255 : 0;
  }

  const linePass = (input, horizontal, dilate) => {
    const output = new Uint8Array(length);
    const lineCount = horizontal ? height : width;
    const lineLength = horizontal ? width : height;
    const radius = Math.floor(kernel / 2);
    const deque = new Int32Array(lineLength + kernel + 2);
    const read = (line, position) => horizontal ? input[line * width + position] : input[position * width + line];
    const write = (line, position, value) => { if (horizontal) output[line * width + position] = value; else output[position * width + line] = value; };
    for (let line = 0; line < lineCount; line++) {
      let head = 0, tail = 0, next = 0;
      for (let position = 0; position < lineLength; position++) {
        const right = Math.min(lineLength - 1, position + radius);
        while (next <= right) {
          const val = read(line, next);
          while (tail > head && (dilate ? read(line, deque[tail - 1]) <= val : read(line, deque[tail - 1]) >= val)) tail--;
          deque[tail++] = next++;
        }
        const left = position - radius;
        while (tail > head && deque[head] < left) head++;
        let value = tail > head ? read(line, deque[head]) : 0;
        if (!dilate && (left < 0 || position + radius >= lineLength)) value = 0;
        write(line, position, value);
      }
    }
    return output;
  };

  const morph = (input, dilate) => linePass(linePass(input, true, dilate), false, dilate);
  const erode = (input) => morph(input, false);
  const dilate = (input) => morph(input, true);
  let current = luminance;
  for (let i = 0; i < iterations; i++) {
    if (operation === "erode") current = erode(current);
    else if (operation === "dilate") current = dilate(current);
    else if (operation === "open") current = dilate(erode(current));
    else current = erode(dilate(current));
  }

  for (let i = 0, p = 0; i < length; i++, p += 4) {
    const value = current[i]; pixels[p] = value; pixels[p + 1] = value; pixels[p + 2] = value;
  }
  self.postMessage({ buffer: pixels.buffer }, [pixels.buffer]);
};
