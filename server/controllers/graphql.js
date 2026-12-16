import { execute } from 'graphql';
import { HttpError } from '../errors.js';
import { queries, schema } from '../graphql/schema.js';
import { prepareQuery } from '../graphql/operation.js';
import { readDomainJson } from '../utils/read-domain-json.js';
import { body } from '../validation.js';

const demoQueries = Object.fromEntries(Object.entries(queries).map(([field,resolve]) =>
  [field,field === 'read' ? resolve : () => {
    throw new HttpError(403,'PRIVATE_DEMO','This private demo only supports sample records.');
  }]
));

export function graphController(router) {
  return async function query(req, res, next) {
    const { query, variables, operationName } = body(
      req.body,
      ['query', 'variables', 'operationName'],
      ['query']
    );
    if (variables != null && (typeof variables !== 'object' || Array.isArray(variables))) {
      throw new HttpError(400, 'GRAPHQL_VALIDATION', 'Supply query variables as an object.');
    }
    let document;
    try {
      document = prepareQuery(schema, query, operationName);
    } catch (error) {
      return res
        .status(400)
        .json({
          errors: [
            {
              message: error.message,
              extensions: { status: 400, code: 'GRAPHQL_VALIDATION', requestId: req.requestId }
            }
          ]
        });
    }
    const result = await execute({
      schema,
      document,
      variableValues: variables,
      operationName,
      rootValue: req.session?.private_demo ? demoQueries : queries,
      contextValue: { read: (path) => readDomainJson(router, req, path) }
    });
    if (!result.errors) return res.json(result);
    const errors = [];
    for (const error of result.errors) {
      const cause = error.originalError;
      if (error.path && !(cause instanceof HttpError)) return next(cause || error);
      const status = cause instanceof HttpError ? cause.status : 400;
      const code = cause instanceof HttpError ? cause.code : 'GRAPHQL_VALIDATION';
      errors.push({
        message: error.message,
        path: error.path,
        extensions: { status, code, requestId: req.requestId }
      });
    }
    return res.status(result.data ? 200 : errors[0].extensions.status).json({ ...result, errors });
  };
}
