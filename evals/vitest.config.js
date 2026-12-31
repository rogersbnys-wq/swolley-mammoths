import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["evals/run.test.jsx"], disableConsoleIntercept: true } });
