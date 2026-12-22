<?php
/**
 * The player block and its Block Hooks auto-insert.
 *
 * @package ListenToThisPost
 */

namespace ListenToThisPost;

defined( 'ABSPATH' ) || exit;

/**
 * Registers the block, hooks it above post content, and guards its render.
 */
class Block {

	const NAME = 'listen-to-this-post/player';

	/**
	 * The bundled English voice, in voices/<key>/.
	 */
	const EN_VOICE = 'heartnano-dsp';

	/**
	 * True while a post's text is being read, so a block placed inside the content cannot recurse.
	 *
	 * @var bool
	 */
	private static $reading = false;

	/**
	 * Register the block from the built folder.
	 */
	public static function register(): void {
		$type = register_block_type( LTTP_PATH . 'build/player' );
		if ( $type ) {
			foreach ( $type->view_script_module_ids as $id ) {
				add_filter( 'script_module_data_' . $id, array( __CLASS__, 'module_data' ) );
			}
		}
	}

	/**
	 * What the player's script needs from the server: where the runtime, the voice and the
	 * endpoint are, and a nonce for a logged-in reader.
	 *
	 * Core prints this as JSON in a script element. The player's markup does not carry these
	 * addresses, because an author can write markup into a post and a reader's click would then
	 * load scripts from an address the author chose.
	 *
	 * @param array $data Data other code added for the module.
	 * @return array
	 */
	public static function module_data( $data ): array {
		$data              = is_array( $data ) ? $data : array();
		$data['assetBase'] = LTTP_URL . 'build/sanotts/';
		$data['voiceBase'] = Voices::base_url();
		$data['voice']     = (string) Voices::for_site();
		$data['restBase']  = rest_url( 'listen-to-this-post/v1/posts/' );
		// Logged-in readers only, so the page visitors get, and page caches keep, does not change.
		if ( is_user_logged_in() ) {
			$data['nonce'] = wp_create_nonce( 'wp_rest' );
		}
		return $data;
	}

	/**
	 * Place the block before the Post Content block while auto-insert is on and the site language has a voice.
	 *
	 * @param string[]                          $hooked   Block types already hooked at this position.
	 * @param string                            $position Relative position: before, after, first_child, last_child.
	 * @param string|null                       $anchor   Anchor block type; null for the root of a template or pattern.
	 * @param \WP_Block_Template|\WP_Post|array|null $context  Template, pattern or post being processed.
	 * @return string[]
	 */
	public static function hook( array $hooked, string $position, ?string $anchor, $context = null ): array {
		if ( 'before' === $position && 'core/post-content' === $anchor && Settings::auto_insert_enabled() && null !== Voices::for_site() ) {
			$hooked[] = self::NAME;
		}
		return $hooked;
	}

	/**
	 * Answers already known in this request, by post ID.
	 *
	 * @var array<int,bool>
	 */
	private static $answers = array();

	/**
	 * Post meta key holding "<plugin version>|<post_modified_gmt>|<1 or 0>". A new release reads
	 * text differently, so an answer stored by another version is computed again.
	 */
	const META_KEY = '_lttp_readable';

	/**
	 * Forget the per-request answers. Tests use it to simulate a new request.
	 */
	public static function reset_cache(): void {
		self::$answers = array();
	}

	/**
	 * Whether the post has anything for a reader to listen to, in the language of the site's voice.
	 *
	 * The answer is stored in post meta against the plugin version and the post's modified time, so a page view does not
	 * run the_content a second time. Known limit: the stored answer refreshes when the post is saved,
	 * not when another plugin changes what the_content outputs.
	 *
	 * @param \WP_Post $post Post.
	 */
	public static function has_readable_text( \WP_Post $post ): bool {
		if ( self::$reading ) {
			return false;
		}
		if ( isset( self::$answers[ $post->ID ] ) ) {
			return self::$answers[ $post->ID ];
		}

		// A preview shows unsaved content under the saved modified time, and a draft is not public:
		// neither may read or write the answer that public visitors share.
		$memoize = 'publish' === $post->post_status && ! is_preview();
		if ( ! $memoize ) {
			return self::compute( $post );
		}

		$stored = explode( '|', (string) get_post_meta( $post->ID, self::META_KEY, true ) );
		if ( 3 === count( $stored ) && LTTP_VERSION === $stored[0] && $stored[1] === $post->post_modified_gmt ) {
			self::$answers[ $post->ID ] = '1' === $stored[2];
			return self::$answers[ $post->ID ];
		}

		$readable = self::compute( $post );
		update_post_meta( $post->ID, self::META_KEY, LTTP_VERSION . '|' . $post->post_modified_gmt . '|' . ( $readable ? '1' : '0' ) );
		self::$answers[ $post->ID ] = $readable;
		return $readable;
	}

	/**
	 * Read the post's text and say whether the voice can read it, with the recursion guard on.
	 *
	 * @param \WP_Post $post Post.
	 */
	private static function compute( \WP_Post $post ): bool {
		self::$reading = true;
		try {
			$sentences = Sentences::for_post( $post );
		} finally {
			self::$reading = false;
		}
		if ( array() === $sentences ) {
			return false;
		}

		$voice   = Voices::for_site();
		$matches = self::EN_VOICE !== $voice || Language::looks_english( $sentences );

		/**
		 * Filters whether a post's text is in the language of the site's voice.
		 *
		 * The answer is stored with the post until the post is saved again.
		 *
		 * @param bool        $matches Whether the text reads as the voice's language.
		 * @param \WP_Post    $post    Post.
		 * @param string|null $voice   Voice key for the site language.
		 */
		return (bool) apply_filters( 'lttp_post_matches_voice', $matches, $post, $voice );
	}
}
