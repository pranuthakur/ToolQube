/** Parse untrusted XML without permitting DTDs, entities or external lookups. */
export function parseSafeXml(xml: string, context = "XML input"): Document {
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) {
    throw new Error(`${context} contains a prohibited DTD or entity declaration.`);
  }
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.querySelector("parsererror")) throw new Error(`${context} could not be parsed as valid XML.`);
  return document;
}
