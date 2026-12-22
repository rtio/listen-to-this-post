<?php
/**
 * Tests for the player block and its auto-insert.
 *
 * @package ListenToThisPost
 */

class BlockTest extends WP_UnitTestCase {

	const BLOCK = 'listen-to-this-post/player';

	public function set_up() {
		parent::set_up();
		delete_option( 'lttp_auto_insert' );
		\ListenToThisPost\Block::reset_cache();
		\ListenToThisPost\Voices::reset_cache();
	}

	private function render() {
		return do_blocks( '<!-- wp:listen-to-this-post/player /-->' );
	}

	private function readable_post( $args = array() ) {
		return self::factory()->post->create(
			array_merge(
				array(
					'post_title'   => 'Hello',
					'post_content' => '<!-- wp:paragraph --><p>Some text to read.</p><!-- /wp:paragraph -->',
				),
				$args
			)
		);
	}

	public function test_block_is_registered() {
		$this->assertTrue( WP_Block_Type_Registry::get_instance()->is_registered( self::BLOCK ) );
	}

	public function test_block_has_an_editor_script_so_it_can_be_placed_by_hand() {
		$type = WP_Block_Type_Registry::get_instance()->get_registered( self::BLOCK );
		$this->assertNotEmpty( $type->editor_script_handles );
		foreach ( $type->editor_script_handles as $handle ) {
			$this->assertTrue( wp_script_is( $handle, 'registered' ), $handle );
		}
	}

	public function test_hooked_before_post_content_when_auto_insert_is_on() {
		$hooked = apply_filters( 'hooked_block_types', array(), 'before', 'core/post-content', null );
		$this->assertContains( self::BLOCK, $hooked );
	}

	public function test_not_hooked_when_auto_insert_is_off() {
		update_option( 'lttp_auto_insert', false );
		$hooked = apply_filters( 'hooked_block_types', array(), 'before', 'core/post-content', null );
		$this->assertNotContains( self::BLOCK, $hooked );
	}

	public function test_not_hooked_at_other_positions_or_anchors() {
		$after = apply_filters( 'hooked_block_types', array(), 'after', 'core/post-content', null );
		$this->assertNotContains( self::BLOCK, $after );
		$title = apply_filters( 'hooked_block_types', array(), 'before', 'core/post-title', null );
		$this->assertNotContains( self::BLOCK, $title );
		// WordPress passes a null anchor for the root of a template or pattern.
		$root = apply_filters( 'hooked_block_types', array(), 'first_child', null, null );
		$this->assertNotContains( self::BLOCK, $root );
	}

	public function test_renders_button_on_a_single_post() {
		$id = $this->readable_post();
		$this->go_to( get_permalink( $id ) );
		$html = $this->render();
		$this->assertStringContainsString( 'data-post-id="' . $id . '"', $html );
		$this->assertStringContainsString( 'Listen to this post', $html );
		$this->assertStringContainsString( 'class="lttp-toggle wp-element-button"', $html );
		// The label changes between Listen, Pause and Resume; a pressed state would repeat it.
		$this->assertStringNotContainsString( 'aria-pressed', $html );
		$this->assertMatchesRegularExpression( '/<progress class="lttp-progress" aria-label="Listening progress"/', $html );
		// The markup carries no address: a forged player in post content must not be able to set one.
		$this->assertSame( 0, preg_match( '/data-(endpoint|asset-base|voice|voice-base|nonce)=/', $html ) );
	}

	public function test_visitor_markup_has_no_nonce() {
		wp_set_current_user( 0 );
		$id = $this->readable_post();
		$this->go_to( get_permalink( $id ) );
		$this->assertStringNotContainsString( 'nonce', $this->render() );
		$this->assertArrayNotHasKey( 'nonce', \ListenToThisPost\Block::module_data( array() ) );
	}

	public function test_script_data_for_a_logged_in_reader_carries_a_rest_nonce() {
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'subscriber' ) ) );
		$data = \ListenToThisPost\Block::module_data( array() );
		$this->assertNotFalse( wp_verify_nonce( $data['nonce'], 'wp_rest' ) );
	}

	public function test_script_data_gives_the_addresses_inside_the_plugin_and_keeps_other_data() {
		$data = \ListenToThisPost\Block::module_data( array( 'other' => 1 ) );
		$this->assertSame( 1, $data['other'] );
		$this->assertSame( LTTP_URL . 'build/sanotts/', $data['assetBase'] );
		$this->assertSame( LTTP_URL, $data['voiceBase'] );
		$this->assertSame( 'heartnano-dsp', $data['voice'] );
		$this->assertSame( rest_url( 'listen-to-this-post/v1/posts/' ), $data['restBase'] );
	}

	public function test_script_data_is_hooked_to_the_id_the_player_script_reads() {
		// blocks/player/view.js reads the element "wp-script-module-data-" plus this id.
		$id = 'listen-to-this-post-player-view-script-module';
		$this->assertContains( $id, WP_Block_Type_Registry::get_instance()->get_registered( self::BLOCK )->view_script_module_ids );
		$this->assertSame( 'heartnano-dsp', apply_filters( 'script_module_data_' . $id, array() )['voice'] );
	}

	private function use_locale( string $locale ): void {
		add_filter(
			'locale',
			static function () use ( $locale ) {
				return $locale;
			}
		);
	}

	public function test_renders_nothing_when_the_site_language_has_no_voice() {
		$id = $this->readable_post();
		$this->go_to( get_permalink( $id ) );
		foreach ( array( 'pt_BR', 'de_DE' ) as $locale ) {
			$this->use_locale( $locale );
			$this->assertSame( '', $this->render(), $locale );
			remove_all_filters( 'locale' );
		}
	}

	public function test_renders_nothing_when_a_voice_file_is_missing() {
		$tmp = untrailingslashit( get_temp_dir() ) . '/lttp-block-' . wp_generate_password( 8, false );
		mkdir( $tmp . '/heartnano-dsp', 0777, true );
		copy( LTTP_PATH . 'voices/heartnano-dsp/front_q8.data', $tmp . '/heartnano-dsp/front_q8.data' );
		copy( LTTP_PATH . 'voices/heartnano-dsp/meta.json', $tmp . '/heartnano-dsp/meta.json' );
		// dsp_decoder_f32.data is left out on purpose.
		add_filter(
			'lttp_voices_dir',
			static function () use ( $tmp ) {
				return $tmp . '/';
			}
		);
		\ListenToThisPost\Voices::reset_cache();

		$id = $this->readable_post();
		$this->go_to( get_permalink( $id ) );
		$html = $this->render();

		unlink( $tmp . '/heartnano-dsp/front_q8.data' );
		unlink( $tmp . '/heartnano-dsp/meta.json' );
		rmdir( $tmp . '/heartnano-dsp' );
		rmdir( $tmp );
		$this->assertSame( '', $html );
	}

	public function test_site_language_voice_is_used_for_a_post_in_another_language() {
		$id = $this->readable_post( array( 'post_content' => '<!-- wp:paragraph --><p>A rápida raposa marrom pula sobre o cão preguiçoso.</p><!-- /wp:paragraph -->' ) );
		$this->go_to( get_permalink( $id ) );
		$this->assertSame( 'en_US', get_locale() );
		$this->assertStringContainsString( 'data-post-id', $this->render() );
	}

	public function test_user_locale_does_not_pick_the_voice() {
		$id = $this->readable_post();
		$this->go_to( get_permalink( $id ) );
		add_filter(
			'determine_locale',
			static function () {
				return 'pt_BR';
			}
		);
		$this->assertStringContainsString( 'data-post-id', $this->render() );
	}

	public function test_not_hooked_when_the_site_language_has_no_voice() {
		$this->use_locale( 'pt_BR' );
		$hooked = apply_filters( 'hooked_block_types', array(), 'before', 'core/post-content', null );
		$this->assertNotContains( self::BLOCK, $hooked );
	}

	public function test_hooked_when_the_site_language_is_english() {
		$this->use_locale( 'en_GB' );
		$hooked = apply_filters( 'hooked_block_types', array(), 'before', 'core/post-content', null );
		$this->assertContains( self::BLOCK, $hooked );
	}

	public function test_renders_nothing_on_archives_pages_and_feeds() {
		$id   = $this->readable_post();
		$page = self::factory()->post->create(
			array(
				'post_type'    => 'page',
				'post_content' => '<p>A page with text.</p>',
			)
		);

		$this->go_to( home_url() );
		$this->assertSame( '', $this->render(), 'home' );

		$this->go_to( get_permalink( $page ) );
		$this->assertSame( '', $this->render(), 'page' );

		$this->go_to( get_feed_link() );
		$this->assertTrue( is_feed() );
		$this->assertSame( '', $this->render(), 'feed' );

		$this->go_to( get_post_comments_feed_link( $id ) );
		$this->assertSame( '', $this->render(), 'post comments feed' );
	}

	public function test_renders_nothing_when_post_has_no_readable_text() {
		$id = $this->readable_post( array( 'post_content' => '<!-- wp:code --><pre class="wp-block-code"><code>echo 1;</code></pre><!-- /wp:code -->' ) );
		$this->go_to( get_permalink( $id ) );
		$this->assertSame( '', $this->render() );
	}

	public function test_block_inside_post_content_does_not_recurse() {
		$id = $this->readable_post( array( 'post_content' => '<!-- wp:listen-to-this-post/player /--><!-- wp:paragraph --><p>Text.</p><!-- /wp:paragraph -->' ) );
		$this->go_to( get_permalink( $id ) );
		$this->assertSame( 1, substr_count( apply_filters( 'the_content', get_post( $id )->post_content ), 'data-post-id' ) );
	}

	public function test_settings_option_is_registered_as_boolean() {
		$settings = get_registered_settings();
		$this->assertArrayHasKey( 'lttp_auto_insert', $settings );
		$this->assertSame( 'boolean', $settings['lttp_auto_insert']['type'] );
		$this->assertTrue( $settings['lttp_auto_insert']['default'] );
	}

	private function count_the_content_calls() {
		$calls = new stdClass();
		$calls->n = 0;
		add_filter(
			'the_content',
			static function ( $content ) use ( $calls ) {
				++$calls->n;
				return $content;
			},
			1
		);
		return $calls;
	}

	public function test_second_request_reads_the_stored_answer_without_running_the_content() {
		$id = $this->readable_post();
		$this->go_to( get_permalink( $id ) );
		$this->assertStringContainsString( 'data-post-id', $this->render() );

		\ListenToThisPost\Block::reset_cache(); // A new request.
		$calls = $this->count_the_content_calls();
		$this->assertStringContainsString( 'data-post-id', $this->render() );
		$this->assertSame( 0, $calls->n );
	}

	public function test_saving_the_post_invalidates_the_stored_answer() {
		global $wpdb;
		$id = $this->readable_post();
		$wpdb->update( $wpdb->posts, array( 'post_modified_gmt' => '2026-01-01 10:00:00' ), array( 'ID' => $id ) );
		clean_post_cache( $id );
		$this->go_to( get_permalink( $id ) );
		$this->assertStringContainsString( 'data-post-id', $this->render() );

		wp_update_post(
			array(
				'ID'           => $id,
				'post_content' => '<!-- wp:code --><pre class="wp-block-code"><code>echo 1;</code></pre><!-- /wp:code -->',
			)
		);
		// Within one second the modified time can repeat, so make the difference explicit.
		$wpdb->update( $wpdb->posts, array( 'post_modified_gmt' => '2026-01-02 10:00:00' ), array( 'ID' => $id ) );
		clean_post_cache( $id );
		\ListenToThisPost\Block::reset_cache();
		$this->go_to( get_permalink( $id ) );
		$this->assertSame( '', $this->render() );
	}

	public function test_the_stored_answer_names_the_plugin_version() {
		$id = $this->readable_post();
		$this->go_to( get_permalink( $id ) );
		$this->render();
		$this->assertSame( LTTP_VERSION . '|' . get_post( $id )->post_modified_gmt . '|1', get_post_meta( $id, '_lttp_readable', true ) );
	}

	public function test_an_answer_stored_by_another_version_is_ignored() {
		$id       = $this->readable_post();
		$modified = get_post( $id )->post_modified_gmt;
		foreach ( array( '0.0.1|' . $modified . '|0', $modified . '|0' ) as $stale ) {
			update_post_meta( $id, '_lttp_readable', $stale );
			\ListenToThisPost\Block::reset_cache();
			$this->go_to( get_permalink( $id ) );
			$this->assertStringContainsString( 'data-post-id', $this->render(), $stale );
			$this->assertSame( LTTP_VERSION . '|' . $modified . '|1', get_post_meta( $id, '_lttp_readable', true ), $stale );
		}
	}

	public function test_two_renders_in_one_request_run_the_content_at_most_once() {
		$id = $this->readable_post();
		$this->go_to( get_permalink( $id ) );
		$calls = $this->count_the_content_calls();
		$this->render();
		$this->render();
		$this->assertLessThanOrEqual( 1, $calls->n );
	}

	public function test_preview_does_not_read_or_write_the_stored_answer() {
		$author = self::factory()->user->create( array( 'role' => 'editor' ) );
		wp_set_current_user( $author );
		$id = $this->readable_post( array( 'post_author' => $author ) );
		wp_create_post_autosave(
			array(
				'post_ID'      => $id,
				'post_type'    => 'post',
				'post_title'   => 'Hello',
				'post_content' => '<!-- wp:code --><pre class="wp-block-code"><code>echo 1;</code></pre><!-- /wp:code -->',
			)
		);

		// What core's _show_post_preview() does when a preview link is opened.
		add_filter( 'the_preview', '_set_preview' );
		$this->go_to( add_query_arg( array( 'p' => $id, 'preview' => 'true' ), home_url( '/' ) ) );
		$this->assertTrue( is_preview() );
		$this->assertStringContainsString( 'echo 1;', get_post()->post_content, 'core swapped the autosave content into the post' );
		$this->assertSame( '', $this->render(), 'preview' );
		$this->assertSame( '', get_post_meta( $id, '_lttp_readable', true ), 'preview wrote the memo' );

		remove_filter( 'the_preview', '_set_preview' );
		\ListenToThisPost\Block::reset_cache();
		wp_set_current_user( 0 );
		$this->go_to( get_permalink( $id ) );
		$this->assertStringContainsString( 'data-post-id', $this->render(), 'normal request after the preview' );
	}

	public function test_draft_viewed_by_its_author_does_not_store_the_answer() {
		$author = self::factory()->user->create( array( 'role' => 'author' ) );
		wp_set_current_user( $author );
		$id = $this->readable_post( array( 'post_status' => 'draft', 'post_author' => $author ) );
		$this->go_to( add_query_arg( array( 'p' => $id, 'post_type' => 'post' ), home_url( '/' ) ) );
		$this->assertTrue( is_singular( 'post' ) );
		$this->assertStringContainsString( 'data-post-id', $this->render() );
		$this->assertSame( '', get_post_meta( $id, '_lttp_readable', true ) );
	}

	public function test_a_post_in_another_language_renders_no_button_on_an_english_site() {
		$id = $this->readable_post(
			array(
				'post_title'   => 'O tempo é nosso recurso mais valioso',
				'post_content' => '<!-- wp:paragraph --><p>O tempo passa depressa e não podemos recuperar as horas que perdemos com coisas sem importância para a nossa vida.</p><!-- /wp:paragraph -->',
			)
		);
		$this->go_to( get_permalink( $id ) );
		$this->assertSame( '', trim( $this->render() ) );

		\ListenToThisPost\Block::reset_cache();
		delete_post_meta( $id, '_lttp_readable' );
		add_filter( 'lttp_post_matches_voice', '__return_true' );
		try {
			$this->assertStringContainsString( 'lttp-toggle', $this->render() );
		} finally {
			remove_filter( 'lttp_post_matches_voice', '__return_true' );
		}
	}

	public function test_button_takes_the_theme_button_class() {
		$id = $this->readable_post();
		$this->go_to( get_permalink( $id ) );
		$this->assertStringContainsString( 'class="lttp-toggle wp-element-button"', $this->render() );
	}
}
