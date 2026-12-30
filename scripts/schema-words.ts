import ts from 'typescript';

/** As much of a JSON Schema as is looked into here. */
interface Schema {
  readonly [key: string]: unknown;
  readonly items?: Schema;
  readonly oneOf?: readonly Schema[];
  readonly anyOf?: readonly Schema[];
  readonly properties?: Readonly<Record<string, Schema>>;
}

/** The public types that the `$defs` are of. */
const DEFINED = { shape: 'TileShape', wall: 'TileWall', gatePicture: 'TilePicture', bridgeBuild: 'BridgeBuild' };

/** `recipe`, the schema of a recipe, with what the JSDoc in `src/tile-recipe.ts` says of each type and of each of its fields. */
export function withWords(recipe: { readonly description: string; readonly $defs: object }): object {
  const program = ts.createProgram(['src/tile-recipe.ts'], { strict: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, types: [] });
  const checker = program.getTypeChecker();
  const exported = checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile('src/tile-recipe.ts')!)!);
  const typeOf = (name: string) => checker.getDeclaredTypeOfSymbol(exported.find(symbol => symbol.name === name)!);
  const said = (node: Schema, symbol: ts.Symbol | undefined) => {
    const words = ts.displayPartsToString(symbol?.getDocumentationComment(checker)).replaceAll('\n', ' ');
    return words ? { ...node, description: words } : node;
  };
  const kindsOf = (type: ts.Type) => {
    const kind = checker.getPropertyOfType(type, 'kind');
    return kind ? partsOf(checker.getTypeOfSymbol(kind)).map(part => (part as ts.StringLiteralType).value) : [];
  };

  const worded = (node: Schema, type: ts.Type): Schema => {
    const parts = partsOf(type);
    if (node.items) return { ...node, items: worded(node.items, checker.getIndexTypeOfType(parts[0], ts.IndexKind.Number)!) };
    for (const key of ['oneOf', 'anyOf'] as const) {
      if (node[key]) return { ...node, [key]: node[key].map(one => worded(one, parts.find(part => isOf(one, part))!)) };
    }
    if (!node.properties) return node;
    const properties = Object.entries(node.properties).map(([key, field]) => {
      const property = checker.getPropertyOfType(parts[0], key)!;
      return [key, said(worded(field, checker.getTypeOfSymbol(property)), property)];
    });
    return said({ ...node, properties: Object.fromEntries(properties) as Schema['properties'] }, parts[0].symbol);
  };
  const isOf = ({ properties = {} }: Schema, type: ts.Type) => {
    const kinds = properties['kind']?.['enum'] as readonly string[] | undefined;
    return kinds ? kinds.some(kind => kindsOf(type).includes(kind)) : Object.keys(properties).every(key => checker.getPropertyOfType(type, key));
  };

  const defined = Object.entries(DEFINED).map(([name, type]) => [name, worded((recipe.$defs as Schema)[name] as Schema, typeOf(type))]);
  return { ...worded(recipe as unknown as Schema, typeOf('WrittenRecipe')), description: recipe.description, $defs: { ...recipe.$defs, ...Object.fromEntries(defined) as Schema } };
}

/** What a value of `type` can be, but for nothing. */
function partsOf(type: ts.Type): readonly ts.Type[] {
  return (type.isUnion() ? type.types : [type]).filter(part => !(part.flags & ts.TypeFlags.Undefined));
}
