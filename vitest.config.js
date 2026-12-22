import { defineConfig } from 'vitest/config';

// Unit tests only: tests/e2e/*.spec.js belongs to Playwright.
export default defineConfig( {
	test: { include: [ 'tests/js/**/*.test.js' ] },
} );
