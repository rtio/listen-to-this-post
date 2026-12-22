<?php
/**
 * Tests for the text endpoint.
 *
 * @package ListenToThisPost
 */

class RestControllerTest extends WP_UnitTestCase {

	private function get( $id ) {
		return rest_do_request( new WP_REST_Request( 'GET', "/listen-to-this-post/v1/posts/$id" ) );
	}

	public function test_published_post_returns_lang_and_sentences() {
		$id  = self::factory()->post->create(
			array(
				'post_title'   => 'Hi',
				'post_content' => '<!-- wp:paragraph --><p>One. Two.</p><!-- /wp:paragraph -->',
			)
		);
		$res = $this->get( $id );
		$this->assertSame( 200, $res->get_status() );
		$this->assertSame( array( 'Hi.', 'One.', 'Two.' ), $res->get_data()['sentences'] );
		$this->assertSame( 'en-US', $res->get_data()['lang'] );
	}

	public function test_published_post_is_cacheable() {
		$id      = self::factory()->post->create( array( 'post_content' => '<p>Text.</p>' ) );
		$headers = $this->get( $id )->get_headers();
		$this->assertSame( 'public, max-age=300', $headers['Cache-Control'] );
	}

	public function test_draft_and_private_posts_are_refused_for_visitors() {
		wp_set_current_user( 0 );
		foreach ( array( 'draft', 'private' ) as $status ) {
			$id = self::factory()->post->create(
				array(
					'post_status'  => $status,
					'post_content' => '<p>Secret.</p>',
				)
			);
			$this->assertSame( 404, $this->get( $id )->get_status(), $status );
		}
	}

	public function test_password_protected_post_is_refused_without_password() {
		$id  = self::factory()->post->create(
			array(
				'post_password' => 'secret',
				'post_content'  => '<p>Secret.</p>',
			)
		);
		$res = $this->get( $id );
		$this->assertSame( 403, $res->get_status() );
		$this->assertArrayNotHasKey( 'sentences', (array) $res->get_data() );
	}

	public function test_private_post_is_served_to_its_author() {
		$author = self::factory()->user->create( array( 'role' => 'author' ) );
		$id     = self::factory()->post->create(
			array(
				'post_author'  => $author,
				'post_status'  => 'private',
				'post_title'   => 'Mine',
				'post_content' => '<p>Private words.</p>',
			)
		);
		wp_set_current_user( $author );
		$res = $this->get( $id );
		$this->assertSame( 200, $res->get_status() );
		$this->assertSame( array( 'Mine.', 'Private words.' ), $res->get_data()['sentences'] );
		$headers = $res->get_headers();
		$this->assertSame( 'private, no-store', $headers['Cache-Control'] );
	}

	/**
	 * A browser request with the login cookie: core treats it as logged out unless it carries a
	 * valid REST nonce. rest_do_request() skips that check, so run it first.
	 *
	 * @param int         $id    Post ID.
	 * @param string|null $nonce X-WP-Nonce header value, or null for none.
	 */
	private function get_with_login_cookie( $id, $nonce ) {
		$GLOBALS['wp_rest_auth_cookie'] = true;
		if ( null !== $nonce ) {
			$_SERVER['HTTP_X_WP_NONCE'] = $nonce;
		}
		try {
			$check = rest_cookie_check_errors( null );
			if ( is_wp_error( $check ) ) {
				return rest_convert_error_to_response( $check );
			}
			return $this->get( $id );
		} finally {
			unset( $GLOBALS['wp_rest_auth_cookie'], $_SERVER['HTTP_X_WP_NONCE'] );
		}
	}

	public function test_author_with_the_nonce_reads_their_own_draft() {
		$author = self::factory()->user->create( array( 'role' => 'author' ) );
		$id     = self::factory()->post->create(
			array(
				'post_author'  => $author,
				'post_status'  => 'draft',
				'post_title'   => 'Draft',
				'post_content' => '<p>Unpublished words.</p>',
			)
		);
		wp_set_current_user( $author );
		$res = $this->get_with_login_cookie( $id, wp_create_nonce( 'wp_rest' ) );
		$this->assertSame( 200, $res->get_status() );
		$this->assertSame( array( 'Draft.', 'Unpublished words.' ), $res->get_data()['sentences'] );
		$this->assertSame( 'private, no-store', $res->get_headers()['Cache-Control'] );

		// Without the nonce the same author is anonymous and the draft is not found.
		wp_set_current_user( $author );
		$this->assertSame( 404, $this->get_with_login_cookie( $id, null )->get_status() );
	}

	public function test_subscriber_with_a_nonce_cannot_read_someone_elses_draft() {
		$author = self::factory()->user->create( array( 'role' => 'author' ) );
		$id     = self::factory()->post->create(
			array(
				'post_author'  => $author,
				'post_status'  => 'draft',
				'post_content' => '<p>Unpublished words.</p>',
			)
		);
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'subscriber' ) ) );
		$this->assertSame( 404, $this->get_with_login_cookie( $id, wp_create_nonce( 'wp_rest' ) )->get_status() );
	}

	public function test_password_protected_post_read_with_the_password_cookie_is_private() {
		$id = self::factory()->post->create(
			array(
				'post_password' => 'secret',
				'post_content'  => '<p>Secret.</p>',
			)
		);
		require_once ABSPATH . WPINC . '/class-phpass.php';
		$hasher = new PasswordHash( 8, true );
		$_COOKIE[ 'wp-postpass_' . COOKIEHASH ] = $hasher->HashPassword( 'secret' );
		try {
			$res = $this->get( $id );
		} finally {
			unset( $_COOKIE[ 'wp-postpass_' . COOKIEHASH ] );
		}
		$this->assertSame( 200, $res->get_status() );
		$this->assertSame( array( 'Secret.' ), array_slice( $res->get_data()['sentences'], -1 ) );
		$this->assertSame( 'private, no-store', $res->get_headers()['Cache-Control'] );
	}

	public function test_unknown_id_and_non_public_post_type_return_404() {
		$this->assertSame( 404, $this->get( 999999 )->get_status() );
		$attachment = self::factory()->attachment->create( array( 'post_status' => 'inherit' ) );
		$this->assertSame( 404, $this->get( $attachment )->get_status() );
	}

	public function test_cache_header_is_private_for_logged_in_requests() {
		$id = self::factory()->post->create( array( 'post_content' => '<p>Text.</p>' ) );
		wp_set_current_user( self::factory()->user->create() );
		$headers = $this->get( $id )->get_headers();
		$this->assertSame( 'private, no-store', $headers['Cache-Control'] );
	}

	public function test_global_post_is_null_again_after_a_request() {
		$id = self::factory()->post->create( array( 'post_content' => '<p>Text.</p>' ) );
		unset( $GLOBALS['post'] );
		$this->get( $id );
		$this->assertTrue( ! isset( $GLOBALS['post'] ) );
	}

	public function test_global_post_is_restored_after_a_request() {
		$other = get_post( self::factory()->post->create( array( 'post_title' => 'Other' ) ) );
		$id    = self::factory()->post->create( array( 'post_content' => '<p>Text.</p>' ) );
		$GLOBALS['post'] = $other;
		$this->get( $id );
		$this->assertSame( $other->ID, $GLOBALS['post']->ID );
	}

	public function test_global_post_is_restored_when_a_content_filter_throws() {
		$other = get_post( self::factory()->post->create() );
		$id    = self::factory()->post->create( array( 'post_content' => '<p>Text.</p>' ) );
		$GLOBALS['post'] = $other;
		$thrower         = static function () {
			throw new RuntimeException( 'boom' );
		};
		add_filter( 'the_content', $thrower );
		try {
			$this->get( $id );
			$this->fail( 'Expected exception.' );
		} catch ( RuntimeException $e ) {
			$this->assertSame( $other->ID, $GLOBALS['post']->ID );
		} finally {
			remove_filter( 'the_content', $thrower );
		}
	}
}
