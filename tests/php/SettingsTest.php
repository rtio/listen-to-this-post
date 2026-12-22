<?php
/**
 * Tests for the voice line on the settings page.
 *
 * @package ListenToThisPost
 */

use ListenToThisPost\Settings;
use ListenToThisPost\Voices;

class SettingsTest extends WP_UnitTestCase {

	public function set_up() {
		parent::set_up();
		Voices::reset_cache();
	}

	private function status(): string {
		ob_start();
		Settings::render_voice_status();
		return ob_get_clean();
	}

	public function test_names_the_voice_in_use_on_an_english_site() {
		$this->assertStringContainsString( 'Voice: heartnano-dsp (English)', $this->status() );
	}

	public function test_says_the_button_is_hidden_when_the_site_language_has_no_voice() {
		add_filter(
			'locale',
			static function () {
				return 'pt_BR';
			}
		);
		$html = $this->status();
		$this->assertStringContainsString( 'notice-warning', $html );
		$this->assertStringContainsString( 'hidden', $html );
		$this->assertStringNotContainsString( 'Voice: heartnano-dsp', $html );
	}
}
