#!/usr/bin/env node
/**
 * scripts/check-undef.mjs
 * ---------------------------------------------------------------------------
 * Scope-aware AST scanner using @babel/parser + @babel/traverse to detect any
 * undefined variable reference (ReferenceError) across every .js/.jsx file in src/.
 * Run before every release via `npm run check:undef`.
 * ---------------------------------------------------------------------------
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const parser = require("@babel/parser");
const traverse = require("@babel/traverse").default;

const GLOBALS = new Set([
  "window", "document", "navigator", "location", "history", "localStorage", "sessionStorage",
  "console", "setTimeout", "clearTimeout", "setInterval", "clearInterval",
  "requestAnimationFrame", "cancelAnimationFrame", "queueMicrotask",
  "fetch", "URL", "URLSearchParams", "Blob", "File", "FileReader", "FormData", "Headers", "Request", "Response",
  "crypto", "TextEncoder", "TextDecoder", "atob", "btoa", "structuredClone", "AbortController", "CustomEvent", "Event",
  "HTMLElement", "Element", "Node", "DOMParser", "ResizeObserver", "IntersectionObserver", "MutationObserver",
  "matchMedia", "getComputedStyle", "alert", "confirm", "prompt", "print", "open", "close", "performance", "Intl",
  "Object", "Array", "String", "Number", "Boolean", "Symbol", "BigInt", "Math", "Date", "RegExp",
  "Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError",
  "Map", "Set", "WeakMap", "WeakSet", "Promise", "Proxy", "Reflect", "JSON",
  "ArrayBuffer", "Uint8Array", "Int32Array", "DataView",
  "parseInt", "parseFloat", "isNaN", "isFinite", "encodeURI", "decodeURI", "encodeURIComponent", "decodeURIComponent",
  "undefined", "NaN", "Infinity", "globalThis", "process", "module", "exports", "require", "__dirname", "__filename", "React", "Buffer"
]);

function walk(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(p));
    else if (/\.(js|jsx)$/.test(ent.name)) out.push(p);
  }
  return out;
}

let issueCount = 0;
for (const file of walk("src")) {
  const code = fs.readFileSync(file, "utf8");
  const ast = parser.parse(code, { sourceType: "module", plugins: ["jsx"] });
  traverse(ast, {
    ReferencedIdentifier(p) {
      const name = p.node.name;
      if (GLOBALS.has(name)) return;
      if (p.parentPath.isJSXOpeningElement() || p.parentPath.isJSXClosingElement()) {
        if (/^[a-z]/.test(name)) return;
      }
      if (!p.scope.hasBinding(name)) {
        const loc = p.node.loc?.start;
        console.error(`UNDEF: ${file}:${loc?.line}:${loc?.column} -> ${name}`);
        issueCount++;
      }
    }
  });
}

if (issueCount > 0) {
  console.error(`\nFAILED: Found ${issueCount} undefined identifier reference(s)!`);
  process.exit(1);
} else {
  console.log("PASS: 0 undefined identifier references across all src/ files.");
}
