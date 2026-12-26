/* Read-only: prints collection counts and index definitions only. */
const connectDatabase = require("../src/config/db");
const mongoose = require("mongoose");

async function main() {
  const connected = await connectDatabase();
  if (!connected) throw new Error("MONGODB_URI is required to inspect indexes.");
  const collections = await mongoose.connection.db.listCollections().toArray();
  for (const { name } of collections.sort((a, b) => a.name.localeCompare(b.name))) {
    const collection = mongoose.connection.db.collection(name);
    const [count, indexes] = await Promise.all([collection.estimatedDocumentCount(), collection.indexes()]);
    console.log(JSON.stringify({ collection: name, documents: count, indexes: indexes.map((i) => ({ name: i.name, key: i.key, unique: Boolean(i.unique), sparse: Boolean(i.sparse), partialFilterExpression: i.partialFilterExpression, expireAfterSeconds: i.expireAfterSeconds })) }));
  }
  await mongoose.disconnect();
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
