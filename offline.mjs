import { build } from "esbuild";
import fs from "node:fs";
const result = await build({
  stdin: {
    contents:
      "import {createRoot} from 'react-dom/client';import Home from './app/page';createRoot(document.querySelector('#root')).render(<Home/>)",
    resolveDir: process.cwd(),
    loader: "tsx",
  },
  define: {
    "process.env.NEXT_PUBLIC_SUPABASE_URL": "undefined",
    "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": "undefined",
    "process.env.NODE_ENV": '"production"',
  },
  jsx: "automatic",
  bundle: true,
  write: false,
  minify: true,
});
const font = fs.readFileSync(
  "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  "base64",
);
const css = fs
  .readdirSync(".next/static/css")
  .map((x) => fs.readFileSync(".next/static/css/" + x, "utf8"))
  .join("")
  .replace(
    /url\([^)]*woff2[^)]*\)/g,
    "url(data:font/woff2;base64," + font + ")",
  );
fs.writeFileSync(
  process.argv[2] || "VibroSense.html",
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VibroSense · Offline replay</title><style>' +
    css +
    '</style><div id="root"></div><script>' +
    result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script") +
    "</script></html>",
);
