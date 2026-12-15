import fs from "node:fs";
import ts from "typescript";

const read = (path) => ts.createSourceFile(path, fs.readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const propertyName = (node) => node.name?.text ?? node.name?.getText().replace(/^['"]|['"]$/g, "");
const literal = (node) => node && ts.isStringLiteralLike(node) ? node.text : undefined;
function variableObject(source, variable) {
  let result;
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && propertyName(node) === variable && node.initializer && ts.isObjectLiteralExpression(node.initializer)) result = node.initializer;
    ts.forEachChild(node, visit);
  };
  visit(source); return result;
}
function objectEntries(object) {
  return (object?.properties ?? []).filter(ts.isPropertyAssignment).map((property) => [propertyName(property), property.initializer]);
}
const toolsSource = read("src/lib/tools.ts"), runnerSource = read("src/components/tools/tool-runner.tsx"), cardSource = read("src/components/tool-card.tsx");
let registry;
const findTools = (node) => {
  if (ts.isVariableDeclaration(node) && propertyName(node) === "TOOLS" && node.initializer && ts.isArrayLiteralExpression(node.initializer)) registry = node.initializer;
  ts.forEachChild(node, findTools);
};
findTools(toolsSource);
if (!registry) throw new Error("Could not find the TOOLS registry array.");
const entries = registry.elements.filter(ts.isObjectLiteralExpression).map((object) => Object.fromEntries(objectEntries(object).map(([key, value]) => [key, literal(value)])));
const live = entries.filter((entry) => entry.status === "live"), soon = entries.filter((entry) => entry.status === "soon");
const componentMap = variableObject(runnerSource, "COMPONENTS"), componentSlugs = new Set(objectEntries(componentMap).map(([key]) => key));
const iconMap = variableObject(cardSource, "ICONS"), icons = new Set(objectEntries(iconMap).map(([key]) => key));
const counts = Object.fromEntries(["pdf", "image", "text", "converter", "document"].map((section) => [section, live.filter((entry) => entry.section === section).length]));
const duplicate = (field) => live.map((entry) => entry[field]).filter(Boolean).filter((value, index, all) => all.indexOf(value) !== index);
const missingComponents = live.filter((entry) => !componentSlugs.has(entry.slug)).map((entry) => entry.slug);
const extraComponents = [...componentSlugs].filter((slug) => !live.some((entry) => entry.slug === slug));
const missingIcons = live.filter((entry) => !icons.has(entry.icon)).map((entry) => `${entry.slug}:${entry.icon}`);
const result = { counts, live: live.length, comingSoon: soon.length, componentMappings: componentSlugs.size, duplicates: { slug: duplicate("slug"), title: duplicate("title"), description: duplicate("description") }, missingComponents, extraComponents, missingIcons };
const expectedTotal = Number(process.argv[2] ?? 300);
const checkpoints = {
  260: { pdf: 80, image: 99, text: 29, converter: 20, document: 32 },
  270: { pdf: 81, image: 108, text: 29, converter: 20, document: 32 },
  280: { pdf: 81, image: 108, text: 37, converter: 22, document: 32 },
  290: { pdf: 81, image: 108, text: 37, converter: 27, document: 37 },
  300: { pdf: 81, image: 108, text: 37, converter: 27, document: 47 },
  358: { pdf: 98, image: 119, text: 45, converter: 34, document: 62 },
  367: { pdf: 98, image: 119, text: 49, converter: 39, document: 62 },
  374: { pdf: 98, image: 119, text: 49, converter: 39, document: 69 },
};
console.log(JSON.stringify(result, null, 2));
if (live.length !== expectedTotal || soon.length !== 2 || componentSlugs.size !== live.length || missingComponents.length || extraComponents.length || missingIcons.length || Object.values(result.duplicates).some((values) => values.length) || JSON.stringify(counts) !== JSON.stringify(checkpoints[expectedTotal])) process.exitCode = 1;
