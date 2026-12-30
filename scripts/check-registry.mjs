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
const toolsSource = read("src/lib/tools.ts"), runnerSource = read("src/components/tools/tool-runner.tsx"), cardSource = read("src/components/tool-icons.tsx");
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
const iconMap = variableObject(cardSource, "TOOL_ICONS"), icons = new Set(objectEntries(iconMap).map(([key]) => key));
const counts = Object.fromEntries(["pdf", "image", "text", "converter", "document", "developer", "audio", "video", "calculator", "utility", "color"].map((section) => [section, live.filter((entry) => entry.section === section).length]).filter(([, count]) => count > 0));
const duplicate = (field) => live.map((entry) => entry[field]).filter(Boolean).filter((value, index, all) => all.indexOf(value) !== index);
const missingComponents = live.filter((entry) => !componentSlugs.has(entry.slug)).map((entry) => entry.slug);
const extraComponents = [...componentSlugs].filter((slug) => !live.some((entry) => entry.slug === slug));
const missingIcons = live.filter((entry) => !icons.has(entry.icon)).map((entry) => `${entry.slug}:${entry.icon}`);
const homeSections = new Set(objectEntries(variableObject(read("src/lib/categories.ts"), "SECTION_META")).map(([key]) => key));
const directorySections = new Set(objectEntries(variableObject(read("src/components/tools-directory.tsx"), "SECTION_ICONS")).map(([key]) => key));
const missingCategoryIcons = Object.keys(counts).filter((key) => !homeSections.has(key) || !directorySections.has(key));
const duplicateSlugs = entries.map((entry) => entry.slug).filter((slug, index, all) => all.indexOf(slug) !== index);
const result = { counts, live: live.length, liveCategories: Object.keys(counts).length, comingSoon: soon.length, componentMappings: componentSlugs.size, duplicates: { slug: duplicateSlugs, title: duplicate("title"), description: duplicate("description") }, missingComponents, extraComponents, missingIcons, missingCategoryIcons };
const expectedTotal = Number(process.argv[2] ?? 552);
const checkpoints = {
  260: { pdf: 80, image: 99, text: 29, converter: 20, document: 32 },
  270: { pdf: 81, image: 108, text: 29, converter: 20, document: 32 },
  280: { pdf: 81, image: 108, text: 37, converter: 22, document: 32 },
  290: { pdf: 81, image: 108, text: 37, converter: 27, document: 37 },
  300: { pdf: 81, image: 108, text: 37, converter: 27, document: 47 },
  358: { pdf: 98, image: 119, text: 45, converter: 34, document: 62 },
  367: { pdf: 98, image: 119, text: 49, converter: 39, document: 62 },
  374: { pdf: 98, image: 119, text: 49, converter: 39, document: 69 },
  384: { pdf: 98, image: 119, text: 49, converter: 39, document: 69, developer: 10 },
  394: { pdf: 98, image: 119, text: 49, converter: 39, document: 69, developer: 12, audio: 4, video: 4 },
  400: { pdf: 98, image: 119, text: 49, converter: 39, document: 69, developer: 12, audio: 4, video: 4, calculator: 3, utility: 2, color: 1 },
  450: { pdf: 98, image: 119, text: 49, converter: 44, document: 69, developer: 27, audio: 10, video: 9, calculator: 11, utility: 7, color: 7 },
  500: { pdf: 98, image: 119, text: 49, converter: 44, document: 69, developer: 39, audio: 20, video: 21, calculator: 18, utility: 13, color: 10 },
  510: { pdf: 98, image: 119, text: 49, converter: 44, document: 69, developer: 48, audio: 21, video: 21, calculator: 18, utility: 13, color: 10 },
  520: { pdf: 98, image: 119, text: 49, converter: 44, document: 69, developer: 48, audio: 29, video: 23, calculator: 18, utility: 13, color: 10 },
  530: { pdf: 98, image: 119, text: 49, converter: 44, document: 69, developer: 48, audio: 29, video: 32, calculator: 19, utility: 13, color: 10 },
  540: { pdf: 98, image: 119, text: 49, converter: 44, document: 69, developer: 48, audio: 29, video: 32, calculator: 28, utility: 14, color: 10 },
  552: { pdf: 100, image: 119, text: 49, converter: 44, document: 69, developer: 48, audio: 29, video: 32, calculator: 28, utility: 20, color: 14 },
  550: { pdf: 98, image: 119, text: 49, converter: 44, document: 69, developer: 48, audio: 29, video: 32, calculator: 28, utility: 20, color: 14 },
};
console.log(JSON.stringify(result, null, 2));
if (live.length !== expectedTotal || soon.length !== (expectedTotal === 552 ? 0 : 2) || componentSlugs.size !== live.length || missingComponents.length || extraComponents.length || missingIcons.length || missingCategoryIcons.length || Object.values(result.duplicates).some((values) => values.length) || JSON.stringify(counts) !== JSON.stringify(checkpoints[expectedTotal])) process.exitCode = 1;
