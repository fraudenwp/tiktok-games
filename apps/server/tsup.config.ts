import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/db/migrate-cli.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node20',
  outDir: 'dist',
  clean: true,
  splitting: true,
  sourcemap: true,
  // Workspace packages ship TypeScript sources, so they are bundled in.
  noExternal: [/^@canli\//],
  // Game renderers are only ever loaded in the browser.
  external: ['pixi.js', 'three'],
});
