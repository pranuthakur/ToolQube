// Runs before hydration and stays installed for the session. While any tool
// upload zone or dynamic tool body is not ready, drops would otherwise fall
// through the inert tool root and make the browser navigate to the file.
// The guard prevents that navigation and stashes the File objects on
// window.__TQ_PRE_READY_DROPS__ (same key as src/lib/pre-ready-drops.ts);
// UploadZone claims them once its handlers exist. Drops landing on an
// already-ready zone are left to react-dropzone untouched.
const PRE_HYDRATION_DROP_GUARD = `(function () {
  var KEY = "__TQ_PRE_READY_DROPS__";
  function pending() {
    return !!document.querySelector('[data-upload-ready="false"],[data-tool-loading="true"]');
  }
  function readyZone(e) {
    var t = e.target;
    return !!(t && t.closest && t.closest('[data-upload-ready="true"]'));
  }
  function onDragOver(e) {
    if (readyZone(e)) return;
    if (pending()) e.preventDefault();
  }
  function onDrop(e) {
    if (readyZone(e) || !pending()) return;
    e.preventDefault();
    e.stopPropagation();
    var dt = e.dataTransfer, files = [];
    if (dt) for (var i = 0; i < dt.files.length; i++) files.push(dt.files[i]);
    if (files.length) {
      var q = window[KEY] || (window[KEY] = []);
      // Tag the batch with its route — window state survives client-side
      // navigation, and UploadZone discards batches from other routes.
      q.push({ path: location.pathname, files: files });
    }
  }
  window.addEventListener("dragover", onDragOver, true);
  window.addEventListener("drop", onDrop, true);
  window.addEventListener("pagehide", function () { delete window[KEY]; });
})();`;

export default function ToolsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: PRE_HYDRATION_DROP_GUARD }} />
      {children}
    </>
  );
}
