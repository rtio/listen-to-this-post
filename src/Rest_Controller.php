<?php
/**
 * REST route that serves a post as sentences.
 *
 * @package ListenToThisPost
 */

namespace ListenToThisPost;

defined( 'ABSPATH' ) || exit;

/**
 * GET /listen-to-this-post/v1/posts/<id>.
 */
class Rest_Controller {

	const NAMESPACE_NAME = 'listen-to-this-post/v1';

	/**
	 * Register the route.
	 */
	public function register_routes(): void {
		register_rest_route(
			self::NAMESPACE_NAME,
			'/posts/(?P<id>\d+)',
			array(
				'methods'             => \WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_item' ),
				'permission_callback' => array( $this, 'permissions_check' ),
				'args'                => array(
					'id' => array(
						'type'              => 'integer',
						'sanitize_callback' => 'absint',
					),
				),
			)
		);
	}

	/**
	 * Allow public post types only, and only posts the visitor may read.
	 *
	 * Attachments count as public post types but have no text to read.
	 * A post that cannot be read answers 404, so its existence is not leaked.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return true|\WP_Error
	 */
	public function permissions_check( \WP_REST_Request $request ) {
		$post      = get_post( (int) $request['id'] );
		$not_found = new \WP_Error( 'lttp_not_found', __( 'Post not found.', 'viva-voz-listen-to-this-post' ), array( 'status' => 404 ) );

		if ( ! $post || 'attachment' === $post->post_type ) {
			return $not_found;
		}
		$type = get_post_type_object( $post->post_type );
		if ( ! $type || ! $type->public ) {
			return $not_found;
		}
		if ( 'publish' !== $post->post_status && ! current_user_can( 'read_post', $post->ID ) ) {
			return $not_found;
		}
		if ( post_password_required( $post ) ) {
			return new \WP_Error( 'lttp_password_required', __( 'This post is password protected.', 'viva-voz-listen-to-this-post' ), array( 'status' => 403 ) );
		}
		return true;
	}

	/**
	 * Return the post's language and sentences.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function get_item( \WP_REST_Request $request ) {
		$post = get_post( (int) $request['id'] );
		if ( ! $post ) {
			return new \WP_Error( 'lttp_not_found', __( 'Post not found.', 'viva-voz-listen-to-this-post' ), array( 'status' => 404 ) );
		}

		$response = new \WP_REST_Response(
			array(
				'lang'      => get_bloginfo( 'language' ),
				'sentences' => Sentences::for_post( $post ),
			)
		);
		// Plugins that filter the_content may vary it by user, so only anonymous output is shared.
		// A password-protected post was unlocked by this reader's cookie: never shared either.
		if ( is_user_logged_in() || '' !== $post->post_password ) {
			$response->header( 'Cache-Control', 'private, no-store' );
		} elseif ( 'publish' === $post->post_status && '' === $post->post_password ) {
			$response->header( 'Cache-Control', 'public, max-age=300' );
		}
		return $response;
	}
}
