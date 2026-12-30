const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const root = path.resolve(__dirname, "..");
const audit = path.join(root, "audit-logs", "performance-phase-7d2a");
const sha = (p) => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const files = [
  "src/lib/video-segment.ts",
  "src/components/tools/video-450.tsx",
  "src/components/tools/video-500.tsx",
  "src/lib/video-500.ts",
];
const manifest = {
  phase: "7d2a",
  generatedAt: new Date().toISOString(),
  note: "Backups are the pre-fix working-tree versions, including all prior uncommitted implementation work. No Git commit or reset was performed.",
  backups: ["backup/video-450.tsx", "backup/video-500.tsx", "backup/audio-expansion.tsx"],
  preFixHashes: Object.fromEntries(
    ["video-450.tsx", "video-500.tsx", "audio-expansion.tsx"].map((f) => [f, sha(path.join(audit, "backup", f))])
  ),
  currentHashes: Object.fromEntries(files.map((f) => [f, sha(path.join(root, f))])),
  currentSizes: Object.fromEntries(files.map((f) => [f, fs.statSync(path.join(root, f)).size])),
  buildId: fs.readFileSync(path.join(root, ".next/BUILD_ID"), "utf8").trim(),
};
fs.writeFileSync(path.join(audit, "backup-manifest.json"), JSON.stringify(manifest, null, 2));

const checkpoint = {
  phase: "7d2a",
  status: "in-progress",
  updatedAt: new Date().toISOString(),
  completed: [
    "workspace-inspection-and-backups",
    "defect-reproduction-before-fix",
    "shared-helper-implementation",
    "video-450-and-500-default-initialization",
    "helper-boundary-tests",
    "typescript-validation",
    "registry-validation",
    "production-build-and-preview-restart",
    "post-fix-form-validity-probe",
    "loop-reliability-probe",
  ],
  pending: [
    "formal-7d2a-chromium-regression",
    "cross-browser-targeted-validity-firefox-webkit",
    "existing-video-regression-chromium-firefox",
    "output-validation-and-evidence-json",
    "changes-summary-and-report",
    "git-after-and-final-checkpoint",
  ],
  buildId: manifest.buildId,
  knownIssues: [
    "Loop export with a full-duration segment and 2+ repeats intermittently fails with a MediaRecorder inactive-state error or no result (~1 in 4 in the probe); short segments and the default-end validation are not affected. Tracked as a separate remaining defect.",
  ],
};
fs.writeFileSync(path.join(audit, "checkpoint.json"), JSON.stringify(checkpoint, null, 2));
console.log("metadata written");