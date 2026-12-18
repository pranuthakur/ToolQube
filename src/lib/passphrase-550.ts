import words from "./wordlists/bip39-english.json";
import { numberIn } from "./mission-550-input";

export function passphrase(count: number, separator: string, cap: boolean, suffix: boolean) {
  numberIn(count, 4, 16, "Word count", true);
  if (![" ", "-", ".", "_"].includes(separator)) throw new Error("Choose a supported separator.");
  function uniform(limit: number) {
    const value = new Uint32Array(1);
    const cutoff = Math.floor(0x1_0000_0000 / limit) * limit;
    do { crypto.getRandomValues(value); } while (value[0] >= cutoff);
    return value[0] % limit;
  }
  const selected = Array.from({ length: count }, () => {
    const word = words[uniform(words.length)];
    return cap ? word[0].toUpperCase() + word.slice(1) : word;
  });
  if (suffix) selected.push(String(uniform(100)).padStart(2, "0"));
  return { value: selected.join(separator), entropy: count * Math.log2(words.length) + (suffix ? Math.log2(100) : 0) };
}

