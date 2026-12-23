<?php
/**
 * Plugin Name:       Viva Voz – Listen to This Post
 * Description:       Adds a "Listen to this post" button that speaks the post in the reader's browser.
 * Version:           0.1.0
 * Requires at least: 6.7
 * Requires PHP:      7.4
 * Author:            Rafael Meneses
 * Author URI:        https://rtio.dev
 * License:           GPL-3.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-3.0.html
 * Text Domain:       viva-voz-listen-to-this-post
 *
 * @package ListenToThisPost
 */

namespace ListenToThisPost;

defined( 'ABSPATH' ) || exit;

define( 'LTTP_VERSION', '0.1.0' );
define( 'LTTP_PATH', plugin_dir_path( __FILE__ ) );
define( 'LTTP_URL', plugin_dir_url( __FILE__ ) );

require_once LTTP_PATH . 'src/Sentences.php';
require_once LTTP_PATH . 'src/Rest_Controller.php';
require_once LTTP_PATH . 'src/Settings.php';
require_once LTTP_PATH . 'src/Block.php';
require_once LTTP_PATH . 'src/Voices.php';
require_once LTTP_PATH . 'src/Language.php';
require_once LTTP_PATH . 'src/Post_Switch.php';

add_action(
	'rest_api_init',
	static function () {
		( new Rest_Controller() )->register_routes();
	}
);

add_action( 'init', array( Block::class, 'register' ) );
add_action( 'init', array( Settings::class, 'register_option' ) );
add_filter( 'hooked_block_types', array( Block::class, 'hook' ), 10, 4 );
Settings::init();
Post_Switch::init();
