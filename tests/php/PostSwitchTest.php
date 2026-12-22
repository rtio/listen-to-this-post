<?php
/**
 * Tests for the per-post switch that hides the Listen button.
 *
 * @package ListenToThisPost
 */

use ListenToThisPost\Post_Switch;

class PostSwitchTest extends WP_UnitTestCase {

	private $id;

	public function set_up() {
		parent::set_up();
		\ListenToThisPost\Block::reset_cache();
		$this->id = self::factory()->post->create(
			array(
				'post_title'   => 'Hello',
				'post_content' => '<!-- wp:paragraph --><p>Some text to read.</p><!-- /wp:paragraph -->',
			)
		);
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'editor' ) ) );
	}

	public function tear_down() {
		unset( $_POST['lttp_post_switch_nonce'], $_POST['lttp_hidden'] );
		parent::tear_down();
	}

	private function render() {
		$this->go_to( get_permalink( $this->id ) );
		return do_blocks( '<!-- wp:listen-to-this-post/player /-->' );
	}

	public function test_a_hidden_post_renders_no_button() {
		$this->assertStringContainsString( 'lttp-toggle', $this->render() );
		update_post_meta( $this->id, '_lttp_hidden', '1' );
		$this->assertSame( '', trim( $this->render() ) );
	}

	public function test_saving_with_the_box_ticked_hides_and_unticked_shows() {
		$_POST['lttp_post_switch_nonce'] = wp_create_nonce( 'lttp_post_switch' );
		$_POST['lttp_hidden']            = '1';
		Post_Switch::save( $this->id );
		$this->assertTrue( Post_Switch::is_hidden( $this->id ) );

		unset( $_POST['lttp_hidden'] );
		Post_Switch::save( $this->id );
		$this->assertFalse( Post_Switch::is_hidden( $this->id ) );
	}

	public function test_a_save_without_the_box_changes_nothing() {
		update_post_meta( $this->id, '_lttp_hidden', '1' );
		Post_Switch::save( $this->id );
		$this->assertTrue( Post_Switch::is_hidden( $this->id ) );
	}

	public function test_a_bad_nonce_or_a_user_who_cannot_edit_changes_nothing() {
		$_POST['lttp_post_switch_nonce'] = 'bad';
		$_POST['lttp_hidden']            = '1';
		Post_Switch::save( $this->id );
		$this->assertFalse( Post_Switch::is_hidden( $this->id ) );

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'subscriber' ) ) );
		$_POST['lttp_post_switch_nonce'] = wp_create_nonce( 'lttp_post_switch' );
		Post_Switch::save( $this->id );
		$this->assertFalse( Post_Switch::is_hidden( $this->id ) );
	}

	public function test_the_box_is_added_to_the_post_editor() {
		global $wp_meta_boxes;
		do_action( 'add_meta_boxes_post', get_post( $this->id ) );
		$this->assertArrayHasKey( 'lttp-post-switch', $wp_meta_boxes['post']['side']['default'] );
	}
}
