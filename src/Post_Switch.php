<?php
/**
 * The per-post switch that hides the Listen button.
 *
 * @package ListenToThisPost
 */

namespace ListenToThisPost;

defined( 'ABSPATH' ) || exit;

/**
 * A checkbox in the post editor's sidebar, stored in post meta.
 */
class Post_Switch {

	const META_KEY = '_lttp_hidden';
	const NONCE    = 'lttp_post_switch_nonce';
	const ACTION   = 'lttp_post_switch';
	const FIELD    = 'lttp_hidden';

	/**
	 * Hook the meta box and its save.
	 */
	public static function init(): void {
		add_action( 'add_meta_boxes_post', array( __CLASS__, 'add_box' ) );
		add_action( 'save_post_post', array( __CLASS__, 'save' ) );
	}

	/**
	 * Whether the author hid the button on this post.
	 *
	 * @param int $post_id Post ID.
	 */
	public static function is_hidden( int $post_id ): bool {
		return '1' === get_post_meta( $post_id, self::META_KEY, true );
	}

	/**
	 * Add the box to the post editor's sidebar.
	 */
	public static function add_box(): void {
		add_meta_box(
			'lttp-post-switch',
			__( 'Listen to this post', 'viva-voz-listen-to-this-post' ),
			array( __CLASS__, 'render_box' ),
			'post',
			'side',
			'default',
			array( '__block_editor_compatible_meta_box' => true )
		);
	}

	/**
	 * The checkbox.
	 *
	 * @param \WP_Post $post Post being edited.
	 */
	public static function render_box( \WP_Post $post ): void {
		wp_nonce_field( self::ACTION, self::NONCE );
		?>
		<label for="<?php echo esc_attr( self::FIELD ); ?>">
			<input type="checkbox" id="<?php echo esc_attr( self::FIELD ); ?>" name="<?php echo esc_attr( self::FIELD ); ?>" value="1" <?php checked( self::is_hidden( $post->ID ) ); ?> />
			<?php esc_html_e( 'Hide the Listen button on this post', 'viva-voz-listen-to-this-post' ); ?>
		</label>
		<?php
	}

	/**
	 * Store the checkbox. A save that does not carry the box, such as a quick edit, changes nothing.
	 *
	 * @param int $post_id Post ID.
	 */
	public static function save( $post_id ): void {
		$post_id = (int) $post_id;
		if ( ! isset( $_POST[ self::NONCE ] ) || ! wp_verify_nonce( sanitize_key( wp_unslash( $_POST[ self::NONCE ] ) ), self::ACTION ) ) {
			return;
		}
		if ( ( defined( 'DOING_AUTOSAVE' ) && DOING_AUTOSAVE ) || wp_is_post_revision( $post_id ) || ! current_user_can( 'edit_post', $post_id ) ) {
			return;
		}
		if ( isset( $_POST[ self::FIELD ] ) ) {
			update_post_meta( $post_id, self::META_KEY, '1' );
		} else {
			delete_post_meta( $post_id, self::META_KEY );
		}
	}
}
