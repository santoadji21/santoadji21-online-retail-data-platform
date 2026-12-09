import { GraphQLClient } from 'graphql-request'

export const API_URL: string = import.meta.env.VITE_API_URL || 'http://127.0.0.1:28090/query'

export const graphqlClient = new GraphQLClient(API_URL)
