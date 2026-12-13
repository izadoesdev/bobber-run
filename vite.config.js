import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  // release tag on analytics events and errors; Railway sets the commit sha at build time
  define: { __BUILD__: JSON.stringify((process.env.RAILWAY_GIT_COMMIT_SHA || 'dev').slice(0, 7)) },
  plugins: [preact(), {
    name: 'compact-glsl',
    apply: 'build',
    // GLSL comments inside template strings survive JS minification. Leave line breaks
    // (preprocessor directives and compiler diagnostics) and shader expressions intact.
    transform(code, id) {
      if (id.endsWith('/src/gl/shaders.ts')) {
        return code.replace(/`[^`]*`/g, shader => shader.replace(/[ \t]*\/\/[^\n]*/g, '').replace(/^[ \t]+/gm, ''));
      }
    },
  }],
  build: {
    target: 'es2022', assetsInlineLimit: 0,
    // The screens share game state with the entry. Keep static dependencies together rather
    // than splitting them into extra requests and separate Brotli dictionaries.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'game', tags: ['$initial'] }] } } },
  },
});
