<?php
/**
 * Settings page: the auto-insert toggle and the voice in use.
 *
 * @package ListenToThisPost
 */

namespace ListenToThisPost;

defined( 'ABSPATH' ) || exit;

/**
 * One page under Settings, built on the Settings API.
 */
class Settings {

	const OPTION = 'lttp_auto_insert';
	const PAGE   = 'listen-to-this-post';
	const GROUP  = 'lttp_settings';

	/**
	 * Hook the page.
	 */
	public static function init(): void {
		add_action( 'admin_init', array( __CLASS__, 'register' ) );
		add_action( 'admin_menu', array( __CLASS__, 'add_page' ) );
	}

	/**
	 * Whether the block is placed above post content automatically.
	 */
	public static function auto_insert_enabled(): bool {
		return (bool) get_option( self::OPTION, true );
	}

	/**
	 * Register the option and its field. The option is also registered outside admin_init so tests and REST see it.
	 */
	public static function register(): void {
		self::register_option();
		add_settings_section( 'lttp_main', '', '__return_false', self::PAGE );
		add_settings_field(
			self::OPTION,
			__( 'Add to posts', 'viva-voz-listen-to-this-post' ),
			array( __CLASS__, 'render_field' ),
			self::PAGE,
			'lttp_main',
			array( 'label_for' => self::OPTION )
		);
	}

	/**
	 * Register the option itself.
	 */
	public static function register_option(): void {
		register_setting(
			self::GROUP,
			self::OPTION,
			array(
				'type'              => 'boolean',
				'default'           => true,
				'sanitize_callback' => 'rest_sanitize_boolean',
			)
		);
	}

	/**
	 * Add the page under Settings.
	 */
	public static function add_page(): void {
		add_options_page(
			__( 'Viva Voz', 'viva-voz-listen-to-this-post' ),
			__( 'Viva Voz', 'viva-voz-listen-to-this-post' ),
			'manage_options',
			self::PAGE,
			array( __CLASS__, 'render_page' )
		);
	}

	/**
	 * The checkbox. An unchecked box posts nothing, so a hidden zero sits before it.
	 */
	public static function render_field(): void {
		?>
		<input type="hidden" name="<?php echo esc_attr( self::OPTION ); ?>" value="0" />
		<label for="<?php echo esc_attr( self::OPTION ); ?>">
			<input type="checkbox" id="<?php echo esc_attr( self::OPTION ); ?>" name="<?php echo esc_attr( self::OPTION ); ?>" value="1" <?php checked( self::auto_insert_enabled() ); ?> />
			<?php esc_html_e( 'Show the Listen button above the content of every post', 'viva-voz-listen-to-this-post' ); ?>
		</label>
		<p class="description"><?php esc_html_e( 'Works with block themes. You can also add the "Listen to this post" block by hand.', 'viva-voz-listen-to-this-post' ); ?></p>
		<?php
	}

	/**
	 * One line: the voice in use, or why the button is hidden.
	 */
	public static function render_voice_status(): void {
		$voice = Voices::for_site();
		if ( null === $voice ) {
			?>
			<div class="notice notice-warning inline"><p><?php esc_html_e( 'The Listen button is hidden because there is no voice for the site language yet.', 'viva-voz-listen-to-this-post' ); ?></p></div>
			<?php
			return;
		}
		?>
		<p>
			<?php
			echo esc_html(
				sprintf(
					/* translators: 1: voice name, 2: language name. */
					__( 'Voice: %1$s (%2$s)', 'viva-voz-listen-to-this-post' ),
					$voice,
					Voices::language_label( $voice )
				)
			);
			?>
		</p>
		<?php
	}

	/**
	 * The page. options.php checks the nonce and the capability when it saves.
	 */
	public static function render_page(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		?>
		<div class="wrap">
			<h1><?php echo esc_html( get_admin_page_title() ); ?></h1>
			<?php self::render_voice_status(); ?>
			<form action="options.php" method="post">
				<?php
				settings_fields( self::GROUP );
				do_settings_sections( self::PAGE );
				submit_button();
				?>
			</form>
		</div>
		<?php
	}
}
