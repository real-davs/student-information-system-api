import { relative } from 'node:path';
import ts from 'typescript';

export type RouteRules = {
  /** `CoursesController.create` */
  name: string;
  /** `ruleCode` keys in the route's `@ApiRuleViolations()`. */
  declared: Set<string>;
  /** `ruleCode` keys of every `RuleViolation` in the code the route can reach. */
  thrown: Set<string>;
  /** Whether the route has `@ApiConflict()`. */
  declaresConflict: boolean;
  /** Plain exceptions, such as `ConflictException`, in the code the route can reach. */
  exceptions: Set<string>;
};

type Scan = { codes: Set<string>; exceptions: Set<string>; calls: Set<ts.Node> };

const ROUTE = new Set(['All', 'Delete', 'Get', 'Head', 'Options', 'Patch', 'Post', 'Put']);

/** `X` in `ruleCode.X`. Anything else can't be followed, so it's refused. */
const ruleKey = (node: ts.Expression | undefined): string => {
  if (
    node &&
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'ruleCode'
  ) {
    return node.name.text;
  }
  throw new Error(`Write rule codes as ruleCode.X, not "${node?.getText() ?? ''}".`);
};

const isFunction = (node: ts.Node): boolean =>
  ts.isMethodDeclaration(node) ||
  ts.isFunctionDeclaration(node) ||
  (ts.isVariableDeclaration(node) &&
    node.initializer !== undefined &&
    (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)));

const decoratorCalls = (node: ts.MethodDeclaration) =>
  (ts.getDecorators(node) ?? []).flatMap(({ expression }) =>
    ts.isCallExpression(expression)
      ? [{ name: expression.expression.getText(), args: expression.arguments }]
      : [],
  );

/**
 * Reads the rule codes of every controller route from the source: what it declares, and
 * what it can throw. It follows each function a route names, whatever the arguments, so
 * a helper's code counts even when this route's arguments rule it out. It can't see
 * through guards, interceptors, event listeners or injected interfaces.
 */
export function readRouteRules(tsconfig: string): RouteRules[] {
  const config = ts.getParsedCommandLineOfConfigFile(
    tsconfig,
    { noEmit: true },
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: ({ messageText }) => {
        throw new Error(ts.flattenDiagnosticMessageText(messageText, '\n'));
      },
    },
  );
  if (!config) throw new Error(`Can't read ${tsconfig}`);

  const program = ts.createProgram(config.fileNames, config.options);
  const checker = program.getTypeChecker();
  const sources = new Set(config.fileNames.map((file) => program.getSourceFile(file)));
  const scans = new Map<ts.Node, Scan>();

  const functionsNamed = (node: ts.Identifier): ts.Node[] => {
    let symbol = ts.isShorthandPropertyAssignment(node.parent)
      ? checker.getShorthandAssignmentValueSymbol(node.parent)
      : checker.getSymbolAtLocation(node);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);

    return (symbol?.declarations ?? []).filter(
      (declaration) => isFunction(declaration) && sources.has(declaration.getSourceFile()),
    );
  };

  const scan = (root: ts.Node): Scan => {
    const known = scans.get(root);
    if (known) return known;

    const found: Scan = { codes: new Set(), exceptions: new Set(), calls: new Set() };
    scans.set(root, found);
    const visit = (node: ts.Node): void => {
      if (ts.isDecorator(node) || ts.isTypeNode(node)) return;
      if (ts.isNewExpression(node) && node.expression.getText() === 'RuleViolation') {
        found.codes.add(ruleKey(node.arguments?.[0]));
      }
      if (ts.isNewExpression(node) && /^\w+Exception$/.test(node.expression.getText())) {
        found.exceptions.add(node.expression.getText());
      }
      if (ts.isIdentifier(node)) {
        for (const target of functionsNamed(node)) found.calls.add(target);
      }
      ts.forEachChild(node, visit);
    };
    ts.forEachChild(root, visit);
    return found;
  };

  const reachable = (route: ts.Node) => {
    const thrown = new Set<string>();
    const exceptions = new Set<string>();
    const nodes = new Set([route]);
    // A Set also visits what is added while it is being read.
    for (const node of nodes) {
      const found = scan(node);
      for (const code of found.codes) thrown.add(code);
      for (const name of found.exceptions) exceptions.add(name);
      for (const call of found.calls) nodes.add(call);
    }
    return { thrown, exceptions };
  };

  const routes: RouteRules[] = [];
  for (const source of sources) {
    if (!source?.fileName.endsWith('.controller.ts')) continue;

    const visit = (node: ts.Node): void => {
      if (ts.isMethodDeclaration(node) && ts.isClassDeclaration(node.parent)) {
        const decorators = decoratorCalls(node);
        if (decorators.some(({ name }) => ROUTE.has(name))) {
          const owner = node.parent.name?.text ?? relative(process.cwd(), source.fileName);
          routes.push({
            name: `${owner}.${node.name.getText()}`,
            declared: new Set(
              decorators
                .filter(({ name }) => name === 'ApiRuleViolations')
                .flatMap(({ args }) => args.map(ruleKey)),
            ),
            declaresConflict: decorators.some(({ name }) => name === 'ApiConflict'),
            ...reachable(node),
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return routes;
}
