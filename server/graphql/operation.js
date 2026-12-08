import { getOperationAST, GraphQLError, Kind, parse, validate } from 'graphql';

// Bounds apply to expanded fragments as well as fields written inline.
// Static validation runs only after the document satisfies the same bounds.
export function prepareQuery(schema, source, name) {
  if (typeof source !== 'string' || source.length > 12000 || (name != null && typeof name !== 'string')) {
    throw new GraphQLError('Supply a valid GraphQL query and operation name.');
  }
  const document = parse(source, { maxTokens: 900 });
  const operation = getOperationAST(document, name);
  if (!operation || operation.operation !== 'query')
    throw new GraphQLError('Select a named query, or send a single read query.');
  const fragments = new Map(
    document.definitions
      .filter((node) => node.kind === Kind.FRAGMENT_DEFINITION)
      .map((node) => [node.name.value, node])
  );
  let fields = 0;
  let rootFields = 0;
  let selections = 0;
  function check(set, depth, active) {
    if (depth > 10) throw new GraphQLError('Use a shallower query.');
    for (const selection of set.selections) {
      if (++selections > 300) throw new GraphQLError('Select fewer fields or fragments.');
      if (selection.kind === Kind.FIELD) {
        if (++fields > 180 || (depth === 1 && ++rootFields > 5))
          throw new GraphQLError('Select fewer fields in this query.');
        if (selection.selectionSet) check(selection.selectionSet, depth + 1, active);
      } else if (selection.kind === Kind.INLINE_FRAGMENT) {
        check(selection.selectionSet, depth, active);
      } else {
        const key = selection.name.value;
        if (active.has(key)) throw new GraphQLError('Fragments cannot contain cycles.');
        const fragment = fragments.get(key);
        if (fragment) check(fragment.selectionSet, depth, new Set([...active, key]));
      }
    }
  }
  check(operation.selectionSet, 1, new Set());
  const errors = validate(schema, document, undefined, { maxErrors: 5 });
  if (errors.length) throw errors[0];
  return document;
}
