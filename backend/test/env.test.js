const test = require("node:test");
const assert = require("node:assert/strict");
process.env.MONGODB_URI = "";
const { normalizeMongoUri } = require("../src/config/env");
const uri = "mongodb+srv://user:pass@example.mongodb.net/test?authSource=admin";
test("normalizeMongoUri strips whitespace, quotes and prefixes", () => {
  assert.equal(normalizeMongoUri(uri), uri);
  assert.equal(normalizeMongoUri(`  ${uri}\n`), uri);
  assert.equal(normalizeMongoUri(`"${uri}"`), uri);
  assert.equal(normalizeMongoUri(`'${uri}'`), uri);
  assert.equal(normalizeMongoUri(`MONGODB_URI=${uri}`), uri);
  assert.equal(normalizeMongoUri(`MONGODB_URI="${uri}"`), uri);
  assert.equal(normalizeMongoUri(`export MONGODB_URI='${uri}'`), uri);
  assert.equal(normalizeMongoUri(`Paste: ${uri}`), uri);
  assert.equal(normalizeMongoUri(""), "");
  assert.equal(normalizeMongoUri(undefined), "");
});
