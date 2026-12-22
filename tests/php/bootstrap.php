<?php
/**
 * PHPUnit bootstrap: loads the WordPress test library from wp-env's tests-cli container.
 *
 * @package ListenToThisPost
 */

$lttp_tests_dir = getenv( 'WP_TESTS_DIR' );
if ( ! $lttp_tests_dir ) {
	$lttp_tests_dir = '/wordpress-phpunit';
}

$lttp_build = dirname( __DIR__, 2 ) . '/build/player/block.json';
if ( ! file_exists( $lttp_build ) ) {
	fwrite( STDERR, "build/player/block.json is missing. Run `npm run build` before the PHP tests.\n" ); // phpcs:ignore WordPress.WP.AlternativeFunctions
	exit( 1 );
}

define( 'WP_TESTS_PHPUNIT_POLYFILLS_PATH', dirname( __DIR__, 2 ) . '/vendor/yoast/phpunit-polyfills' );

require_once $lttp_tests_dir . '/includes/functions.php';

tests_add_filter(
	'muplugins_loaded',
	static function () {
		require dirname( __DIR__, 2 ) . '/listen-to-this-post.php';
	}
);

require $lttp_tests_dir . '/includes/bootstrap.php';
