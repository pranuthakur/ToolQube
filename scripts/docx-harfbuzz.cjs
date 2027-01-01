// Emscripten ships a universal loader. Turbopack resolves even the unreachable
// Node-only import("module") in the browser bundle.
module.exports = function browserHarfBuzz(source) {
  return source
    .replace(/if\(ENVIRONMENT_IS_NODE\)\{const\{createRequire\}.*?\)\}/, "")
    .replace(/if\(ENVIRONMENT_IS_NODE\)\{var fs=.*?\}else if\(ENVIRONMENT_IS_WEB/, "if(ENVIRONMENT_IS_WEB");
};
