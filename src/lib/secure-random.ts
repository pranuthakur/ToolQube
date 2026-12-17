export function randomIndex(size: number) {
  if (!Number.isSafeInteger(size) || size < 1 || size > 256) throw new Error("Invalid random selection size.");
  const sample = new Uint8Array(1);
  const limit = 256 - (256 % size);
  do { crypto.getRandomValues(sample); } while (sample[0] >= limit);
  return sample[0] % size;
}

const characterGroups = {
  Uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  Lowercase: "abcdefghijklmnopqrstuvwxyz",
  Numbers: "0123456789",
  Symbols: "!@#$%^&*()-_=+[]{};:,.<>?",
};
export type PasswordGroup = keyof typeof characterGroups;
export const passwordGroups = Object.keys(characterGroups) as PasswordGroup[];

export function generatePasswords(length: number, count: number, selected: PasswordGroup[], excludeAmbiguous: boolean) {
  if (!Number.isInteger(length) || length < 8 || length > 128 || !Number.isInteger(count) || count < 1 || count > 20 || !selected.length) {
    throw new Error("Choose at least one character set, a length from 8 to 128 and a count from 1 to 20.");
  }
  const groups = [...new Set(selected)].map((key) => {
    if (!Object.hasOwn(characterGroups, key)) throw new Error("Choose valid character sets.");
    return excludeAmbiguous ? characterGroups[key].replace(/[0O1Il|]/g, "") : characterGroups[key];
  });
  const alphabet = groups.join("");
  // Rejection of entire candidates samples uniformly from strings satisfying all selected sets.
  const passwords = Array.from({ length: count }, () => {
    for (let attempt = 0; attempt < 512; attempt++) {
      const password = Array.from({ length }, () => alphabet[randomIndex(alphabet.length)]).join("");
      if (groups.every((group) => [...password].some((character) => group.includes(character)))) return password;
    }
    throw new Error("Could not sample a matching password. Try generating again.");
  });

  // Inclusion-exclusion counts precisely the strings that contain every required set.
  let possibilities = BigInt(0);
  for (let mask = 0; mask < (1 << groups.length); mask++) {
    let size = alphabet.length, excluded = 0;
    groups.forEach((group, index) => { if (mask & (1 << index)) { size -= group.length; excluded++; } });
    const combinations = BigInt(size) ** BigInt(length);
    possibilities += excluded % 2 ? -combinations : combinations;
  }
  return { passwords, entropy: Math.floor(Math.log2(Number(possibilities))) };
}
