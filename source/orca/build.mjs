// Rebuild the editor from a clean checkout. Keep shared assets in the release once.
import { build } from "esbuild";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const repo = resolve(root, "..");
const dist = join(here, "dist");
// Never leave the previous full set in a reused distribution directory.
for (const name of ["fonts", "dist/fonts"]) {
  const path = name === "fonts" ? join(repo,name) : join(here,name);
  if (!existsSync(path)) continue;
  for (const file of readdirSync(path)) {
    if (!["hand","marker","CREDITS.txt","OFL.txt"].includes(file)) {
      throw Error("Unexpected asset in "+path+": "+file+". Use a clean build directory.");
    }
  }
}
const text = (path) => readFileSync(path, "utf8");
const output = new Map();
// Optional fonts are distributed separately from the bundled editor.
// Reuse the checked-in data literal, without executing the editor in Node.
// Pass a replacement asset map (paths to strings) in assets.json to change it.
const bundled = text(join(repo,"studio.js"));
const start = bundled.indexOf('{"/fonts/manifest.json":');
const end = bundled.indexOf("};async function", start);
const replacement = process.argv[2];
if (!replacement && (start < 0 || end < start)) throw Error("Missing asset map. Supply assets.json.");
const literal = replacement ? JSON.stringify(JSON.parse(text(replacement))) : bundled.slice(start, end+1);
const result = await build({
  loader: { ".zhijian": "json" },
  absWorkingDir: here, entryPoints: ["main.jsx"], outfile: "studio.js",
  platform: "browser", target: "chrome120", jsx: "automatic", format: "iife",
  define: { "process.env.NODE_ENV": '"production"' },
  alias: { "@": root }, tsconfig: join(root, "tsconfig.json"),
  nodePaths: [join(here, "node_modules")],
  bundle: true, minify: true, charset: "utf8", write: false, metafile: true,
  plugins: [{
    name: "offline-studio",
    setup(builder) {
      // Resolve shared components against this lockfile even when Next has
      // its own React installed at the project root.
      builder.onResolve({ filter: /^[a-z]/ }, (args) => {
        if (args.resolveDir === here || args.resolveDir.includes("node_modules")) return;
        return builder.resolve(args.path, { kind: args.kind, resolveDir: here });
      });
      builder.onResolve({ filter: /^virtual:assets$/ }, () => ({ path: "data", namespace: "bundled" }));
      builder.onLoad({ filter: /.*/, namespace: "bundled" }, () => ({
        contents: `
          const data = ${literal};
          export async function readLocal(path) {
            if (!Object.hasOwn(data, path)) throw new Error("缺少本地素材 " + path);
            return new Response(data[path]);
          }`,
      }));
      builder.onLoad({ filter: /\/(?:fontfaces\.ts|library\.tsx)$/ }, ({ path }) => {
        const source = text(path).replaceAll("fetch(", "readLocal(").replaceAll("url(/fonts/", "url(./fonts/");
        return { loader: path.endsWith(".tsx") ? "tsx" : "ts",
          contents: 'import { readLocal } from "virtual:assets";\n' + source };
      });
    },
  }],
});
for (const file of result.outputFiles) {
  if (file.path.endsWith("studio.js")) output.set("studio.js", file.contents);
}
const packages = new Set();
for (const path of Object.keys(result.metafile.outputs["studio.js"].inputs)) {
  const dir = path.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1];
  if (dir) packages.add(dir);
}
const licenses = [...packages].sort().map(dir => {
  const pkg = resolve(here, dir);
  const info = JSON.parse(text(join(pkg, "package.json")));
  const license = readdirSync(pkg).find(name => /^licen[cs]e(?:\.(?:txt|md))?$/i.test(name));
  return info.name + " " + info.version + "\n" + (license ? text(join(pkg, license)) : info.license);
});
output.set("DEPENDENCIES.txt", licenses.join("\n\n"));


// Reuse the release styles and WOFF2 set; styles are maintained in the shared web project.
for (const path of ["index.html","blank.zhijian","studio.css"]) output.set(path, text(join(repo, path)));
for (const path of readdirSync(join(repo, "fonts"), { recursive:true, withFileTypes:true })) {
  if (!path.isFile()) continue;
  const name = join(path.parentPath,path.name).slice(repo.length+1);
  output.set(name,readFileSync(join(repo,name)));
}
for (const [name, body] of output) {
  const path = join(dist, name);
  mkdirSync(dirname(path), { recursive:true });
  writeFileSync(path,body);
}
console.log("Editor ready in dist/");
