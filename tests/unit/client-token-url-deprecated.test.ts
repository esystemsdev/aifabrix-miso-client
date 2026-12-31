import * as path from "path";
import * as ts from "typescript";

/**
 * The URL client-token helpers are deprecated: nothing puts a client token in an
 * application URL. They stay exported, unchanged, until the next major version.
 */
const DEPRECATED_EXPORTS = [
  "extractClientTokenFromUrl",
  "removeClientTokenFromUrl",
  "ClientTokenUrlSource",
  "ExtractClientTokenFromUrlOptions",
  "RemoveClientTokenFromUrlOptions",
];

function deprecatedExportNames(): string[] {
  const entry = path.resolve(__dirname, "../../src/sdk-exports.ts");
  const source = ts.createSourceFile(
    path.basename(entry),
    ts.sys.readFile(entry) ?? "",
    ts.ScriptTarget.Latest,
    true,
  );
  const helper = path.resolve(__dirname, "../../src/utils/client-token-url.ts");
  const helperSource = ts.createSourceFile(
    path.basename(helper),
    ts.sys.readFile(helper) ?? "",
    ts.ScriptTarget.Latest,
    true,
  );
  const declared = new Set<string>();
  helperSource.statements.forEach((statement) => {
    const named = statement as ts.Statement & { name?: ts.Identifier };
    if (named.name && ts.getJSDocDeprecatedTag(statement)) {
      declared.add(named.name.text);
    }
  });
  const exported: string[] = [];
  source.statements.forEach((statement) => {
    if (
      !ts.isExportDeclaration(statement) ||
      !statement.moduleSpecifier ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== "./utils/client-token-url" ||
      !statement.exportClause ||
      !ts.isNamedExports(statement.exportClause)
    ) {
      return;
    }
    statement.exportClause.elements.forEach((element) => {
      if (declared.has(element.name.text)) exported.push(element.name.text);
    });
  });
  return exported.sort();
}

describe("client-token-url deprecation", () => {
  it("marks every URL client-token export as deprecated", () => {
    expect(deprecatedExportNames()).toEqual([...DEPRECATED_EXPORTS].sort());
  });
});
