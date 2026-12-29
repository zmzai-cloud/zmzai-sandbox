import path from "node:path";
import { fileURLToPath } from "node:url";

import { configDefaults, defineConfig } from "vitest/config";

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));
const mongoTests = ["**/*.mongo.test.ts"];

export default defineConfig({
  envDir: false,
  resolve: { alias: { "@": rootDirectory } },
  test: {
    environment: "node",
    env: { MONGODB_URI: "", BILLING_INGEST_URL: "" },
    server: { deps: { inline: ["@zmzai/contracts"] } },
    projects: [
      { extends: true, test: { name: "unit", exclude: [...configDefaults.exclude, ...mongoTests] } },
      { extends: true, test: { name: "mongo", include: mongoTests } },
    ],
  },
});
