<?php
/**
 * Tests for uninstall.php.
 *
 * @package ListenToThisPost
 */

class UninstallTest extends WP_UnitTestCase {

	public function test_uninstall_removes_the_option_and_the_post_meta() {
		update_option( 'lttp_auto_insert', false );
		$posts = self::factory()->post->create_many( 2 );
		foreach ( $posts as $id ) {
			update_post_meta( $id, '_lttp_readable', LTTP_VERSION . '|2026-12-22 10:00:00|1' );
			update_post_meta( $id, '_lttp_hidden', '1' );
		}
		$other = self::factory()->post->create();
		update_post_meta( $other, 'unrelated', 'kept' );

		if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
			define( 'WP_UNINSTALL_PLUGIN', 'listen-to-this-post/listen-to-this-post.php' );
		}
		include LTTP_PATH . 'uninstall.php';

		global $wpdb;
		$this->assertSame( '0', $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM $wpdb->options WHERE option_name = %s", 'lttp_auto_insert' ) ) );
		foreach ( $posts as $id ) {
			$this->assertSame( '', get_post_meta( $id, '_lttp_readable', true ) );
			$this->assertSame( '', get_post_meta( $id, '_lttp_hidden', true ) );
		}
		$this->assertSame( 'kept', get_post_meta( $other, 'unrelated', true ) );
	}
}
