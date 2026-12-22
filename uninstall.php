<?php
/**
 * Removes the plugin's option and stored post meta when the plugin is deleted.
 *
 * @package ListenToThisPost
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

$lttp_uninstall_site = static function () {
	delete_option( 'lttp_auto_insert' );
	delete_post_meta_by_key( '_lttp_readable' );
	delete_post_meta_by_key( '_lttp_hidden' );
};

if ( is_multisite() ) {
	foreach ( get_sites(
		array(
			'fields' => 'ids',
			'number' => 0,
		)
	) as $lttp_site_id ) {
		switch_to_blog( $lttp_site_id );
		$lttp_uninstall_site();
		restore_current_blog();
	}
} else {
	$lttp_uninstall_site();
}
