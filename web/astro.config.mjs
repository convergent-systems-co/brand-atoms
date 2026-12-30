// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  site: 'https://brand-atoms.com',
  integrations: [react()],
  output: 'static',
  // Astro 7 defaults to JSX whitespace rules, which drop the space where a line
  // breaks between text and an inline element. Keep HTML whitespace rules.
  compressHTML: true,
  build: {
    inlineStylesheets: 'auto',
  },
});
