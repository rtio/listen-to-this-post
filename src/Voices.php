<?php
/**
 * The voices the plugin ships and which one a site language gets.
 *
 * @package ListenToThisPost
 */

namespace ListenToThisPost;

defined( 'ABSPATH' ) || exit;

/**
 * The only place that knows which voices exist and where their files are.
 */
class Voices {

	/**
	 * Bundled voices: file name => byte size, from the voice's meta.json, or null for a file that only has
	 * to exist. A voice is installed when every file exists and each weight file has its size.
	 * meta.json is text: a deploy that converts line endings changes its size, not its meaning.
	 * Files are not hashed at request time.
	 */
	const VOICES = array(
		'heartnano-dsp' => array(
			'files' => array(
				'dsp_decoder_f32.data' => 188936,
				'front_q8.data'        => 75504,
				'meta.json'            => null,
			),
		),
	);

	/**
	 * Installed answers for this request, by directory and voice key.
	 *
	 * @var array<string,bool>
	 */
	private static $installed = array();

	/**
	 * Forget the per-request answers. Tests use it to simulate a new request.
	 */
	public static function reset_cache(): void {
		self::$installed = array();
	}

	/**
	 * The voice key for a site language, or null when there is none.
	 *
	 * @param string $locale Locale such as en_US, as get_locale() returns it.
	 */
	public static function for_locale( string $locale ): ?string {
		$key = ( 'en' === $locale || 0 === strpos( $locale, 'en_' ) ) ? Block::EN_VOICE : null;

		/**
		 * Filters the voice for a site language.
		 *
		 * A result that is not a bundled, installed voice key means no voice.
		 *
		 * @param string|null $key    Voice key, or null.
		 * @param string      $locale Site locale.
		 */
		$key = apply_filters( 'lttp_voice_for_locale', $key, $locale );

		return ( is_string( $key ) && self::is_installed( $key ) ) ? $key : null;
	}

	/**
	 * Whether every file of a bundled voice exists, with its recorded size where it has one.
	 *
	 * @param string $key Voice key.
	 */
	public static function is_installed( string $key ): bool {
		if ( ! isset( self::VOICES[ $key ] ) ) {
			return false;
		}
		$dir = self::directory();
		$id  = $dir . $key;
		if ( ! isset( self::$installed[ $id ] ) ) {
			$ok = true;
			foreach ( self::VOICES[ $key ]['files'] as $name => $bytes ) {
				$path = $dir . $key . '/' . $name;
				if ( ! is_file( $path ) || ( null !== $bytes && filesize( $path ) !== $bytes ) ) {
					$ok = false;
					break;
				}
			}
			self::$installed[ $id ] = $ok;
		}
		return self::$installed[ $id ];
	}

	/**
	 * The URL the player passes as voiceBase: the plugin root, the parent of voices/.
	 */
	public static function base_url(): string {
		return LTTP_URL;
	}

	/**
	 * The voice for this site's language, or null. Uses the site language, not the user's.
	 */
	public static function for_site(): ?string {
		return self::for_locale( get_locale() );
	}

	/**
	 * Display name of a bundled voice, for the settings page.
	 *
	 * @param string $key Voice key.
	 */
	public static function language_label( string $key ): string {
		return Block::EN_VOICE === $key ? __( 'English', 'viva-voz-listen-to-this-post' ) : '';
	}

	/**
	 * Directory that holds the voice folders, with a trailing slash.
	 */
	private static function directory(): string {
		/**
		 * Filters the directory that holds the voice folders. Tests point it at a temporary directory.
		 *
		 * @param string $dir Directory path with a trailing slash.
		 */
		return trailingslashit( (string) apply_filters( 'lttp_voices_dir', LTTP_PATH . 'voices/' ) );
	}
}
