<?php
/**
 * Server markup for the player block.
 *
 * Rendered only on a single post that has something to read in the language of the site's voice,
 * and that its author did not switch off.
 *
 * @package ListenToThisPost
 *
 * @var array    $attributes Block attributes.
 * @var string   $content    Block content.
 * @var WP_Block $block      Block instance.
 */

defined( 'ABSPATH' ) || exit;

if ( ! is_singular( 'post' ) || is_feed() ) {
	return;
}

$lttp_post_id = isset( $block->context['postId'] ) ? (int) $block->context['postId'] : (int) get_the_ID();
// The global post carries preview content when core swapped it in; get_post() would not.
$lttp_post = ( isset( $GLOBALS['post'] ) && $GLOBALS['post'] instanceof WP_Post && $lttp_post_id === (int) $GLOBALS['post']->ID )
	? $GLOBALS['post']
	: ( $lttp_post_id ? get_post( $lttp_post_id ) : null );
if ( ! $lttp_post || post_password_required( $lttp_post ) || \ListenToThisPost\Post_Switch::is_hidden( $lttp_post_id ) ) {
	return;
}

$lttp_voice = \ListenToThisPost\Voices::for_site();
if ( null === $lttp_voice ) {
	return;
}

if ( ! \ListenToThisPost\Block::has_readable_text( $lttp_post ) ) {
	return;
}
?>
<div <?php echo get_block_wrapper_attributes( array( 'data-post-id' => (string) $lttp_post_id ) ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- escaped by core. ?>
	data-endpoint="<?php echo esc_url( rest_url( 'listen-to-this-post/v1/posts/' . $lttp_post_id ) ); ?>"
	data-asset-base="<?php echo esc_url( LTTP_URL . 'build/sanotts/' ); ?>"
	data-voice="<?php echo esc_attr( $lttp_voice ); ?>"
	data-voice-base="<?php echo esc_url( \ListenToThisPost\Voices::base_url() ); ?>"<?php
	// Logged-in readers only, so the markup visitors get, and page caches keep, does not change.
	if ( is_user_logged_in() ) :
		?> data-nonce="<?php echo esc_attr( wp_create_nonce( 'wp_rest' ) ); ?>"<?php endif; ?>>
	<button type="button" class="lttp-toggle wp-element-button"><?php esc_html_e( 'Listen to this post', 'listen-to-this-post' ); ?></button>
	<progress class="lttp-progress" aria-label="<?php esc_attr_e( 'Listening progress', 'listen-to-this-post' ); ?>" value="0" max="1" hidden></progress>
	<p class="lttp-status" role="status" hidden></p>
</div>
