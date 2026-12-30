import { deepTests, type DeepCase } from "./deep-helpers";
import cases from "./document-cases.json";

deepTests(cases as DeepCase[]);
