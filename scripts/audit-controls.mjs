import ts from "typescript";
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const files = [];
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (path.endsWith(".tsx")) files.push(path);
  }
}
walk("src");
const controls = [];
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  function visit(node) {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node;
      const tag = opening.tagName.getText(source);
      if (["Button", "button", "Link", "NavLink", "a", "form"].includes(tag)) {
        const props = opening.attributes.properties.filter(ts.isJsxAttribute);
        const attributes = Object.fromEntries(
          props.map((p) => [
            p.name.getText(source),
            p.initializer?.getText(source) ?? "true",
          ]),
        );
        const children = ts.isJsxElement(node)
          ? node.children
              .map((c) => (ts.isJsxText(c) ? c.text.trim() : ""))
              .filter(Boolean)
              .join(" ")
          : "";
        const action = attributes.onClick
          ? "onClick"
          : attributes.onSubmit
            ? "onSubmit"
            : attributes.to || attributes.href
              ? "navegação"
              : attributes.type === '"submit"' || attributes.type === "'submit'"
                ? "submit"
                : attributes.asChild
                  ? "elemento filho"
                  : tag === "Button"
                    ? "verificar contexto de formulário"
                    : "controle local";
        controls.push({
          file,
          line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
          tag,
          label: attributes["aria-label"] ?? children ?? "",
          action,
          disabled: attributes.disabled ?? "",
          target: attributes.to ?? attributes.href ?? "",
        });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
mkdirSync("docs/audit", { recursive: true });
writeFileSync(
  "docs/audit/controls.json",
  JSON.stringify(controls, null, 2) + "\n",
);
const byAction = Object.fromEntries(
  [...new Set(controls.map((c) => c.action))].map((a) => [
    a,
    controls.filter((c) => c.action === a).length,
  ]),
);
console.log(
  JSON.stringify({ files: files.length, controls: controls.length, byAction }),
);
