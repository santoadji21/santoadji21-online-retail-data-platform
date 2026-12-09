import type { CodegenConfig } from '@graphql-codegen/cli'

// Skema dibaca dari berkas (bukan server), sehingga codegen deterministik dan offline.
const config: CodegenConfig = {
  schema: '../api/graph/schema.graphqls',
  documents: 'src/graphql/*.graphql',
  generates: {
    'src/gql/generated.ts': {
      plugins: ['typescript-operations', 'typed-document-node'],
      config: {
        scalars: { Date: 'string', Decimal: 'string' },
        enumsAsTypes: true,
      },
    },
  },
}

export default config
