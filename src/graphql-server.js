const { ApolloServer } = require('@apollo/server');
const { startStandaloneServer } = require('@apollo/server/standalone');

const { typeDefs } = require('./graphql/schema');
const { resolvers } = require('./graphql/resolvers');

const PORT = process.env.GRAPHQL_PORT || 4000;

async function main() {
  const server = new ApolloServer({ typeDefs, resolvers });
  const { url } = await startStandaloneServer(server, {
    listen: { port: PORT },
  });
  console.log(`GraphQL sandbox available at ${url}`);
}

main().catch((err) => {
  console.error('Failed to start GraphQL server:', err);
  process.exit(1);
});
