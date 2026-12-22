/**
 * Playwright config: the @wordpress/scripts defaults, pointed at the wp-env dev site (port 8888)
 * and at this plugin's tests/e2e folder.
 */
process.env.WP_BASE_URL ??= 'http://localhost:8888';

const { defineConfig } = require( '@playwright/test' );
const base = require( '@wordpress/scripts/config/playwright.config.js' );

module.exports = defineConfig( {
	...base,
	testDir: './tests/e2e',
	webServer: { ...base.webServer, command: 'npx wp-env start' },
} );
