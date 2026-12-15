/* Bounded, isolated execution for user-supplied regular expressions. */
const MAX_TEXT_LENGTH = 200_000;
const MAX_PATTERN_LENGTH = 2_048;
const MAX_REPLACEMENT_LENGTH = 200_000;
const MAX_OUTPUT_LENGTH = 1_000_000;
const MAX_MATCHES = 500;
const MAX_MATCH_SAMPLE = 2_048;
const ALLOWED_FLAGS = new Set(["g", "i", "m", "s", "u", "y"]);

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function validate({ pattern, text, replacement = "", flags = "" }, textLimit = MAX_TEXT_LENGTH) {
  if (typeof pattern !== "string" || pattern.length > MAX_PATTERN_LENGTH) throw new Error("Patterns are limited to 2,048 characters.");
  if (typeof text !== "string" || text.length > textLimit) throw new Error(`Input text is limited to ${textLimit.toLocaleString()} characters.`);
  if (typeof replacement !== "string" || replacement.length > MAX_REPLACEMENT_LENGTH) throw new Error("Replacement text is limited to 200,000 characters.");
  if (typeof flags !== "string" || [...flags].some((flag) => !ALLOWED_FLAGS.has(flag)) || new Set(flags).size !== flags.length) {
    throw new Error("Use each supported regex flag at most once: g, i, m, s, u, y.");
  }
}

function advanceStringIndex(text, index, unicode) {
  if (!unicode || index + 1 >= text.length) return index + 1;
  const first = text.charCodeAt(index);
  const second = text.charCodeAt(index + 1);
  return first >= 0xd800 && first <= 0xdbff && second >= 0xdc00 && second <= 0xdfff ? index + 2 : index + 1;
}

function appendBounded(parts, currentLength, value) {
  const nextLength = currentLength + value.length;
  if (nextLength > MAX_OUTPUT_LENGTH) {
    throw new Error("Regex output exceeds the 1,000,000 character safety limit.");
  }
  if (value) parts.push(value);
  return nextLength;
}

function expandReplacement(template, match, captures, offset, text, namedCaptures) {
  const parts = [];
  let length = 0;
  const append = (value) => { length = appendBounded(parts, length, value); };

  for (let index = 0; index < template.length; index++) {
    if (template[index] !== "$" || index + 1 >= template.length) {
      append(template[index]);
      continue;
    }

    const next = template[index + 1];
    if (next === "$") { append("$"); index++; continue; }
    if (next === "&") { append(match); index++; continue; }
    if (next === "`") { append(text.slice(0, offset)); index++; continue; }
    if (next === "'") { append(text.slice(offset + match.length)); index++; continue; }
    if (next === "<" && namedCaptures) {
      const close = template.indexOf(">", index + 2);
      if (close !== -1) {
        const name = template.slice(index + 2, close);
        append(namedCaptures[name] ?? "");
        index = close;
        continue;
      }
    }

    if (next >= "1" && next <= "9") {
      const first = Number(next);
      const secondChar = template[index + 2];
      const second = secondChar >= "0" && secondChar <= "9" ? first * 10 + Number(secondChar) : 0;
      if (second > 0 && second <= captures.length) {
        append(captures[second - 1] ?? "");
        index += 2;
        continue;
      }
      if (first <= captures.length) {
        append(captures[first - 1] ?? "");
        index++;
        continue;
      }
    }

    append("$");
  }

  return parts.join("");
}

function replaceBounded(text, expression, replacementForMatch) {
  let outputLength = 0;
  let lastEnd = 0;
  const result = text.replace(expression, (...args) => {
    let namedCaptures;
    if (typeof args[args.length - 1] === "object" && args[args.length - 1] !== null) namedCaptures = args.pop();
    args.pop(); // input string
    const offset = args.pop();
    const match = args[0];
    const captures = args.slice(1);
    outputLength = appendBounded([], outputLength, text.slice(lastEnd, offset));
    const replacement = replacementForMatch({ match, captures, offset, namedCaptures });
    outputLength = appendBounded([], outputLength, replacement);
    lastEnd = offset + match.length;
    return replacement;
  });
  if (result.length > MAX_OUTPUT_LENGTH) {
    throw new Error("Regex output exceeds the 1,000,000 character safety limit.");
  }
  return result;
}

function testerResult(message) {
  validate(message);
  const flags = message.flags;
  const global = flags.includes("g") || flags.includes("y");
  // The tester has historically treated sticky mode as global when listing
  // matches. Replacement itself continues to honor all selected flags.
  let listFlags = flags.replace("y", "");
  if (global && !listFlags.includes("g")) listFlags += "g";
  const listRegex = new RegExp(message.pattern, listFlags);
  const matches = [];
  let count = 0;
  let match;
  do {
    match = listRegex.exec(message.text);
    if (!match) break;
    count++;
    if (matches.length < MAX_MATCHES) {
      matches.push({
        index: match.index,
        text: match[0].length > MAX_MATCH_SAMPLE ? `${match[0].slice(0, MAX_MATCH_SAMPLE)}…` : match[0],
        groups: match.slice(1).map((value) => (value ?? "∅").slice(0, MAX_MATCH_SAMPLE)),
      });
    }
    if (!global) break;
    if (match[0] === "") listRegex.lastIndex = advanceStringIndex(message.text, listRegex.lastIndex, listRegex.unicode);
  } while (count < MAX_MATCHES);

  const replaceRegex = new RegExp(message.pattern, flags);
  const replaced = replaceBounded(message.text, replaceRegex, ({ match, captures, offset, namedCaptures }) =>
    expandReplacement(message.replacement, match, captures, offset, message.text, namedCaptures));
  return { kind: "tester", ok: true, matches, count: Math.min(count, MAX_MATCHES), replaced };
}

function replaceResult(message, textLimit = MAX_TEXT_LENGTH) {
  validate(message, textLimit);
  let pattern = message.pattern;
  if (message.literal) {
    pattern = escapeRegExp(pattern);
    if (message.wholeWord) pattern = `\\b${pattern}\\b`;
  }
  const flags = `${message.ignoreCase ? "i" : ""}g`;
  const expression = new RegExp(pattern, flags);
  let count = 0;
  const output = replaceBounded(message.text, expression, ({ match }) => {
    count++;
    return message.all === false && count > 1 ? match : message.replacement;
  });
  return { kind: "replace", ok: true, output, count };
}

function batchReplaceResult(message) {
  if (!Array.isArray(message.rules) || message.rules.length < 1 || message.rules.length > 20) {
    throw new Error("Add between 1 and 20 ordered replacement rules.");
  }
  if (typeof message.text !== "string" || message.text.length > MAX_TEXT_LENGTH) {
    throw new Error("Input text is limited to 200,000 characters.");
  }
  let output = message.text;
  const ruleCounts = [];
  for (const rule of message.rules) {
    validate({ ...rule, text: output }, MAX_OUTPUT_LENGTH);
    if (!rule.pattern) throw new Error("Replacement patterns cannot be empty.");
    const result = replaceResult({ kind: "replace", ...rule, text: output }, MAX_OUTPUT_LENGTH);
    output = result.output;
    ruleCounts.push(result.count);
    if (output.length > MAX_OUTPUT_LENGTH) throw new Error("Regex output exceeds the 1,000,000 character safety limit.");
  }
  return { kind: "batch-replace", ok: true, output, ruleCounts };
}

self.onmessage = (event) => {
  const message = event.data;
  try {
    const result = message.kind === "tester" ? testerResult(message) : message.kind === "batch-replace" ? batchReplaceResult(message) : replaceResult(message);
    self.postMessage({ id: message.id, ...result });
  } catch (error) {
    self.postMessage({ id: message?.id, kind: message?.kind, ok: false, error: error instanceof Error ? error.message : "The regular expression could not be evaluated." });
  }
};
