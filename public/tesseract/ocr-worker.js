// Tesseract.js 7 accepts {code, data} for loadLanguage but its initialize
// handler joins .data instead of .code. Normalize only the initialization
// message before the bundled worker receives it.
self.addEventListener("message", ({ data }) => {
  if (data.action === "initialize" && Array.isArray(data.payload.langs)) {
    data.payload.langs = data.payload.langs.map(lang => typeof lang === "string" ? lang : lang.code);
  }
});
importScripts("./worker.min.js");
