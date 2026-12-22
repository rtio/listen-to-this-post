<?php
/**
 * Tests for the check that a post is in the language of the voice.
 *
 * @package ListenToThisPost
 */

use ListenToThisPost\Language;

class LanguageTest extends WP_UnitTestCase {

	public function test_english_text_looks_english() {
		$this->assertTrue( Language::looks_english( array( 'Communication is oxygen.', 'If you ever find yourself scheduling meetings, this is a short but sharp read.' ) ) );
	}

	public function test_technical_english_with_few_small_words_looks_english() {
		$this->assertTrue( Language::looks_english( array( 'Printer: Elegoo Neptune Pro.', 'Filament: black PLA premium.', 'Models: gridfinity rebuilt, sliced with OrcaSlicer for the drawer.' ) ) );
	}

	/**
	 * @dataProvider other_languages
	 */
	public function test_text_in_another_language_does_not_look_english( $text ) {
		$this->assertFalse( Language::looks_english( array( $text ) ) );
	}

	public function other_languages() {
		return array(
			'Portuguese' => array( 'Code review não funciona. Este post agora vive no meu blog em português, onde escrevo sobre trabalho e tecnologia.' ),
			'Spanish'    => array( 'El tiempo es nuestro recurso más valioso y no podemos recuperarlo cuando lo perdemos en cosas sin importancia.' ),
			'French'     => array( 'Le temps est notre ressource la plus précieuse et nous ne pouvons pas le récupérer une fois perdu.' ),
			'German'     => array( 'Die Zeit ist unsere wertvollste Ressource und wir können sie nicht zurückholen, wenn sie einmal verloren ist.' ),
			'Italian'    => array( 'Il tempo è la nostra risorsa più preziosa e non possiamo recuperarlo quando lo perdiamo in cose inutili.' ),
		);
	}

	public function test_a_short_english_text_with_one_common_word_looks_english() {
		$this->assertTrue( Language::looks_english( array( 'Listen test post.', 'First sentence here.', 'Second sentence follows.', 'Third one ends it.' ) ) );
	}

	public function test_a_long_text_with_a_stray_english_word_does_not_look_english() {
		$text = 'O tempo passa depressa e não podemos recuperar as horas perdidas com coisas sem importância para a nossa vida, por isso escolho com cuidado onde coloco a minha atenção todos os dias, the end.';
		$this->assertFalse( Language::looks_english( array( $text ) ) );
	}

	public function test_a_text_under_twelve_words_is_not_judged() {
		$this->assertTrue( Language::looks_english( array( 'Olá.', 'Feliz aniversário, meu amor.' ) ) );
	}

	public function test_code_sample_markers_are_not_counted() {
		$sentences = array_merge( array( 'Este post agora vive no meu blog em português, onde escrevo sobre trabalho.' ), array_fill( 0, 20, 'Code sample.' ) );
		$this->assertFalse( Language::looks_english( $sentences ) );
	}
}
