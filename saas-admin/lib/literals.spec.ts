import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ts from 'typescript';

it('không viết tiếng Việt trực tiếp trong mã Admin ngoài chú thích và test', () => {
  const root = join(__dirname, '..');
  const found: string[] = [];
  function scan(path: string) {
    for (const file of readdirSync(path, { withFileTypes: true })) {
      const name = join(path, file.name);
      if (file.isDirectory()) {
        if (!['node_modules', 'messages', '.next', 'coverage'].includes(file.name)) scan(name);
      } else if (/\.[cm]?[jt]sx?$/.test(name) && !/\.(spec|test)\.[jt]sx?$/.test(name)) {
        const source = ts.createSourceFile(name, readFileSync(name, 'utf8'), ts.ScriptTarget.Latest, true);
        function visit(node: ts.Node) {
          if (
            (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node) || ts.isJsxText(node)) &&
            /[À-ÖØ-öø-ỹ]/.test(node.text.normalize('NFC'))
          ) {
            found.push(name.slice(root.length + 1) + ':' + (source.getLineAndCharacterOfPosition(node.getStart()).line + 1));
          }
          ts.forEachChild(node, visit);
        }
        visit(source);
      }
    }
  }
  scan(root);
  expect(found).toEqual([]);
});
