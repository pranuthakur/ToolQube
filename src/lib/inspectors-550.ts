import { boundedObject, inputText } from "./mission-550-input";

export async function parseConfiguration(source: string) {
  inputText(source);
  const { parseDocument, visit, isAlias } = await import("yaml");
  const document = parseDocument(source, { uniqueKeys: true, strict: true, schema: "core" });
  if (document.errors.length || document.warnings.length) throw new Error("Invalid configuration. Check syntax, duplicate keys and tags.");
  visit(document, (_key, node, path) => {
    if (path.length > 24 || isAlias(node)) throw new Error("Configuration exceeds the nesting limit or uses an alias.");
  });
  return boundedObject(document.toJS({ maxAliasCount: 0 }));
}

const map = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

function declarationNames(argument: string, instruction: string) {
  const first = /^[A-Za-z_]\w*/.exec(argument)?.[0];
  if (!first) return [];
  if (instruction === "ARG" || argument[first.length] !== "=") return [first];
  const words = argument.match(/(?:[^\s"'\\]|"(?:[^"\\]|\\.)*"|'[^']*'|\\.)+/g) ?? [];
  return words.flatMap((word) => {
    const name = /^([A-Za-z_]\w*)=/.exec(word)?.[1];
    return name ? [name] : [];
  });
}

export async function inspectOpenApi(source: string) {
  const spec = await parseConfiguration(source);
  if (typeof spec.openapi !== "string" || !/^3\.[01]\.\d+$/.test(spec.openapi)) throw new Error("Use an OpenAPI 3.0 or 3.1 specification.");
  const info = map(spec.info);
  const issues = ["title", "version"].filter((key) => typeof info?.[key] !== "string" || !String(info[key]).trim()).map((key) => "Missing info." + key);
  if (!map(spec.paths) && (spec.openapi.startsWith("3.0") || (!map(spec.webhooks) && !map(spec.components)))) issues.push("Missing paths.");
  let referenceCount = 0;
  function countReferences(value: unknown) {
    if (value && typeof value === "object") {
      if (Object.hasOwn(value, "$ref")) referenceCount++;
      Object.values(value).forEach(countReferences);
    }
  }
  countReferences(spec);
  const operations = [];
  for (const [path, value] of Object.entries(map(spec.paths) ?? {})) {
    if (!path.startsWith("/")) continue;
    const item = map(value);
    if (!item) { issues.push(path + " must be a mapping."); continue; }
    for (const method of ["get", "put", "post", "delete", "options", "head", "patch", "trace"]) {
      if (!Object.hasOwn(item, method)) continue;
      const operation = map(item[method]);
      if (!operation) { issues.push(method.toUpperCase() + " " + path + " must be a mapping."); continue; }
      const responses = map(operation.responses) ?? {};
      if (!Object.keys(responses).length) issues.push(method.toUpperCase() + " " + path + " has no responses.");
      operations.push({ path, method: method.toUpperCase(), summary: operation.summary, pathParameters: list(item.parameters), operationParameters: list(operation.parameters), responses });
    }
  }
  return { version: spec.openapi, title: info?.title, referenceCount, operations, issues };
}

export function inspectDockerfile(source: string) {
  inputText(source);
  const instructions = source.split(/\r?\n/);
  const directive = instructions.find((line) => /^\s*#\s*escape\s*=/i.test(line));
  if (directive && !directive.trim().endsWith("\\")) throw new Error("Only the default backslash escape is supported.");
  const stages: { image: string; name: string | null; ports: string[]; environment: string[]; instructions: string[] }[] = [];
  const issues: string[] = [];
  let pending = "";
  for (const physical of instructions) {
    const line = physical.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.endsWith("\\")) { pending += line.slice(0, -1) + " "; continue; }
    const match = /^([a-z]+)\s+(.+)$/i.exec(pending + line);
    pending = "";
    if (!match) throw new Error("Each Dockerfile instruction needs an argument.");
    const instruction = match[1].toUpperCase();
    const argument = match[2];
    if (/(?:^|\s)\d*<</.test(argument)) throw new Error("Heredoc instructions are outside the supported subset.");
    if (instruction === "FROM") {
      const parts = /^(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+([\w.-]+))?$/i.exec(argument);
      if (!parts) throw new Error("Invalid FROM instruction.");
      const image = /^(?:[\w./:-]+(?:@sha256:[a-f\d]{64})?|\$\{?\w+\}?)$/i.test(parts[1]) ? parts[1] : "[masked]";
      if (image !== "scratch" && !image.includes("@") && !image.split("/").at(-1)?.includes(":")) issues.push("Stage " + (stages.length + 1) + " has an unpinned or implicit image tag.");
      stages.push({ image, name: parts[2] ?? null, ports: [], environment: [], instructions: [] });
      continue;
    }
    const stage = stages.at(-1);
    if (!stage) {
      if (instruction !== "ARG") throw new Error("Only ARG may precede the first FROM.");
      if (/secret|token|password|key/i.test(argument.split("=")[0])) issues.push("A global ARG name suggests a secret.");
      continue;
    }
    stage.instructions.push(instruction);
    if (instruction === "EXPOSE") {
      for (const port of argument.split(/\s+/)) {
        if (/^\d{1,5}(?:\/(?:tcp|udp))?$/i.test(port) && parseInt(port) > 0 && parseInt(port) <= 65535) stage.ports.push(port);
        else issues.push("An EXPOSE entry could not be interpreted as a literal port.");
      }
    }
    if (instruction === "ENV" || instruction === "ARG") {
      const names = declarationNames(argument, instruction);
      stage.environment.push(...names.map((name) => name + "=[masked]"));
      if (!names.length) issues.push("An environment instruction could not be interpreted and was masked.");
      if (names.some((name) => /secret|token|password|key/i.test(name))) issues.push("A declaration name suggests a secret.");
    }
    if (instruction === "ADD") issues.push("Review ADD sources and extraction behavior.");
  }
  if (pending || !stages.length) throw new Error("A complete FROM stage is required.");
  if (!stages.at(-1)?.instructions.includes("USER")) issues.push("The final stage inherits the base image user.");
  return { stages, issues };
}

export async function inspectCompose(source: string) {
  const compose = await parseConfiguration(source);
  const issues: string[] = [];
  const services = map(compose.services);
  const volumes = map(compose.volumes);
  const networks = map(compose.networks);
  if (!services || !Object.keys(services).length) issues.push("Provide a non-empty services mapping.");
  for (const key of ["volumes", "networks"] as const) {
    if (Object.hasOwn(compose, key) && !map(compose[key])) issues.push(key + " must be a mapping.");
    for (const [name, entry] of Object.entries(map(compose[key]) ?? {})) {
      if (entry !== null && !map(entry)) issues.push(key + "." + name + " must be a mapping or null.");
    }
  }
  if (compose.include || compose.extends) issues.push("External files are outside the supported subset.");
  for (const [name, value] of Object.entries(services ?? {})) {
    const service = map(value);
    if (!service) { issues.push(name + " must be a mapping."); continue; }
    if (!/^[a-zA-Z0-9_.-]+$/.test(name)) issues.push("Invalid service name " + name + ".");
    if (service.extends) issues.push(name + " uses extends, which is outside the supported subset.");
    if (typeof service.image !== "string" && typeof service.build !== "string" && !map(service.build)) issues.push(name + " requires an image or build in this subset.");
    const serviceReferences: string[] = [];
    for (const key of ["network_mode", "ipc", "pid"]) {
      const value = service[key];
      if (typeof value === "string" && value.startsWith("service:")) serviceReferences.push(value.slice(8));
    }
    for (const key of ["links", "volumes_from"]) for (const value of list(service[key])) {
      if (typeof value === "string" && !value.startsWith("container:")) serviceReferences.push(value.split(":")[0]);
    }
    for (const reference of serviceReferences) {
      if (!Object.hasOwn(services ?? {}, reference)) issues.push(name + " references an undeclared service.");
    }
    for (const key of ["depends_on", "networks"] as const) {
      if (!Object.hasOwn(service, key)) continue;
      const expected = key === "depends_on" ? services : networks;
      const definition = service[key];
      if (!Array.isArray(definition) && !map(definition)) { issues.push(name + "." + key + " must be a list or mapping."); continue; }
      const entries = Array.isArray(definition) ? definition : Object.keys(map(definition) ?? {});
      const seen = new Set<unknown>();
      for (const item of entries) {
        if (seen.has(item)) issues.push(name + " declares a duplicate " + key + " entry.");
        seen.add(item);
        if (key === "depends_on" && item === name) issues.push(name + " depends on itself.");
        if (typeof item !== "string" || (!Object.hasOwn(expected ?? {}, item) && !(key === "networks" && item === "default"))) issues.push(name + " references an undeclared " + key + " entry.");
      }
    }
    if (Object.hasOwn(service, "volumes") && !Array.isArray(service.volumes)) issues.push(name + ".volumes must be a list.");
    for (const mount of list(service.volumes)) {
      const entry = map(mount);
      const short = typeof mount === "string" ? /^([a-zA-Z0-9_.-]+):\//.exec(mount) : null;
      const volume = short?.[1] ?? (entry?.type === "volume" ? entry.source : undefined);
      if (typeof volume === "string" && !Object.hasOwn(volumes ?? {}, volume)) issues.push(name + " references an undeclared named volume.");
      if (typeof mount !== "string" && !entry) issues.push(name + " contains an invalid volume entry.");
    }
  }
  return { services: Object.keys(services ?? {}), networks: Object.keys(networks ?? {}), volumes: Object.keys(volumes ?? {}), issues };
}
