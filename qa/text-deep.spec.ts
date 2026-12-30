import cases from "./text-cases.json";
import { deepTests, type DeepCase } from "./deep-helpers";

deepTests(cases as DeepCase[]);
