<?php
/**
 * Tests for the voice mapping and install check.
 *
 * @package ListenToThisPost
 */

use ListenToThisPost\Voices;

class VoicesTest extends WP_UnitTestCase {

	private $tmp = '';

	public function set_up() {
		parent::set_up();
		Voices::reset_cache();
	}

	public function tear_down() {
		if ( '' !== $this->tmp ) {
			foreach ( glob( $this->tmp . '/heartnano-dsp/*' ) ?: array() as $file ) {
				unlink( $file );
			}
			@rmdir( $this->tmp . '/heartnano-dsp' );
			@rmdir( $this->tmp );
			$this->tmp = '';
		}
		Voices::reset_cache();
		parent::tear_down();
	}

	/**
	 * Copy the bundled voice into a temp directory and point Voices at it.
	 */
	private function copy_voice_to_temp(): string {
		$this->tmp = untrailingslashit( get_temp_dir() ) . '/lttp-voices-' . wp_generate_password( 8, false );
		mkdir( $this->tmp . '/heartnano-dsp', 0777, true );
		foreach ( array_keys( Voices::VOICES['heartnano-dsp']['files'] ) as $name ) {
			copy( LTTP_PATH . 'voices/heartnano-dsp/' . $name, $this->tmp . '/heartnano-dsp/' . $name );
		}
		add_filter(
			'lttp_voices_dir',
			function () {
				return $this->tmp . '/';
			}
		);
		Voices::reset_cache();
		return $this->tmp;
	}

	public function test_english_locales_map_to_heartnano_dsp() {
		foreach ( array( 'en', 'en_US', 'en_GB', 'en_AU', 'en_CA' ) as $locale ) {
			$this->assertSame( 'heartnano-dsp', Voices::for_locale( $locale ), $locale );
		}
	}

	public function test_other_locales_and_empty_map_to_null() {
		foreach ( array( 'pt_BR', 'pt_PT', 'de_DE', 'fr_FR', 'ens', 'english', '' ) as $locale ) {
			$this->assertNull( Voices::for_locale( $locale ), "'$locale'" );
		}
	}

	public function test_filter_can_override_the_mapping() {
		add_filter(
			'lttp_voice_for_locale',
			function ( $key, $locale ) {
				return 'pt_BR' === $locale ? 'heartnano-dsp' : $key;
			},
			10,
			2
		);
		$this->assertSame( 'heartnano-dsp', Voices::for_locale( 'pt_BR' ) );
		$this->assertSame( 'heartnano-dsp', Voices::for_locale( 'en_US' ) );
		$this->assertNull( Voices::for_locale( 'de_DE' ) );
	}

	public function test_filter_receives_the_default_key_and_the_locale() {
		$seen = array();
		add_filter(
			'lttp_voice_for_locale',
			function ( $key, $locale ) use ( &$seen ) {
				$seen[] = array( $key, $locale );
				return $key;
			},
			10,
			2
		);
		Voices::for_locale( 'en_GB' );
		Voices::for_locale( 'pt_BR' );
		$this->assertSame( array( array( 'heartnano-dsp', 'en_GB' ), array( null, 'pt_BR' ) ), $seen );
	}

	public function test_filter_returning_an_unknown_key_means_no_voice() {
		add_filter(
			'lttp_voice_for_locale',
			function () {
				return 'not-a-voice';
			}
		);
		$this->assertNull( Voices::for_locale( 'en_US' ) );
	}

	public function test_filter_returning_a_non_string_means_no_voice() {
		add_filter( 'lttp_voice_for_locale', '__return_false' );
		$this->assertNull( Voices::for_locale( 'en_US' ) );
	}

	public function test_filter_cannot_hand_out_a_voice_whose_files_are_missing() {
		$this->copy_voice_to_temp();
		unlink( $this->tmp . '/heartnano-dsp/dsp_decoder_f32.data' );
		Voices::reset_cache();
		$this->assertNull( Voices::for_locale( 'en_US' ) );
	}

	public function test_bundled_voice_is_installed() {
		$this->assertTrue( Voices::is_installed( 'heartnano-dsp' ) );
	}

	public function test_unknown_voice_is_not_installed() {
		$this->assertFalse( Voices::is_installed( 'portuguese' ) );
		$this->assertFalse( Voices::is_installed( '../heartnano-dsp' ) );
	}

	public function test_a_copy_of_the_voice_in_another_directory_is_installed() {
		$this->copy_voice_to_temp();
		$this->assertTrue( Voices::is_installed( 'heartnano-dsp' ) );
	}

	public function test_a_missing_voice_file_means_not_installed() {
		$this->copy_voice_to_temp();
		unlink( $this->tmp . '/heartnano-dsp/front_q8.data' );
		Voices::reset_cache();
		$this->assertFalse( Voices::is_installed( 'heartnano-dsp' ) );
	}

	public function test_a_voice_file_of_the_wrong_size_means_not_installed() {
		$this->copy_voice_to_temp();
		file_put_contents( $this->tmp . '/heartnano-dsp/dsp_decoder_f32.data', 'truncated' );
		Voices::reset_cache();
		$this->assertFalse( Voices::is_installed( 'heartnano-dsp' ) );
	}

	public function test_meta_json_with_converted_line_endings_is_still_installed() {
		$this->copy_voice_to_temp();
		$meta = $this->tmp . '/heartnano-dsp/meta.json';
		file_put_contents( $meta, str_replace( "\n", "\r\n", file_get_contents( $meta ) ) );
		$this->assertNotSame( filesize( LTTP_PATH . 'voices/heartnano-dsp/meta.json' ), filesize( $meta ) );
		Voices::reset_cache();
		$this->assertTrue( Voices::is_installed( 'heartnano-dsp' ) );
	}

	public function test_a_missing_meta_json_means_not_installed() {
		$this->copy_voice_to_temp();
		unlink( $this->tmp . '/heartnano-dsp/meta.json' );
		Voices::reset_cache();
		$this->assertFalse( Voices::is_installed( 'heartnano-dsp' ) );
	}

		public function test_the_answer_is_cached_for_the_request() {
		$this->copy_voice_to_temp();
		$this->assertTrue( Voices::is_installed( 'heartnano-dsp' ) );
		unlink( $this->tmp . '/heartnano-dsp/dsp_decoder_f32.data' );
		$this->assertTrue( Voices::is_installed( 'heartnano-dsp' ), 'cached' );
		Voices::reset_cache();
		$this->assertFalse( Voices::is_installed( 'heartnano-dsp' ), 'after a new request' );
	}

	public function test_base_url_is_the_plugin_root() {
		$this->assertSame( LTTP_URL, Voices::base_url() );
	}

	public function test_manifest_matches_the_bundled_files() {
		foreach ( Voices::VOICES['heartnano-dsp']['files'] as $name => $bytes ) {
			$path = LTTP_PATH . 'voices/heartnano-dsp/' . $name;
			if ( null === $bytes ) {
				$this->assertFileExists( $path );
				continue;
			}
			$this->assertSame( $bytes, filesize( $path ), $name );
		}
	}

	public function test_weight_files_are_checked_by_size_and_meta_json_by_existence() {
		$files = Voices::VOICES['heartnano-dsp']['files'];
		$this->assertIsInt( $files['front_q8.data'] );
		$this->assertIsInt( $files['dsp_decoder_f32.data'] );
		$this->assertNull( $files['meta.json'] );
	}
}
