<?php
/**
 * Tests for sentence extraction.
 *
 * @package ListenToThisPost
 */

use ListenToThisPost\Sentences;

class SentencesTest extends WP_UnitTestCase {

	public function test_title_is_first_sentence() {
		$this->assertSame( array( 'My title.', 'Hello there.' ), Sentences::from_html( 'My title', '<p>Hello there.</p>' ) );
	}

	public function test_title_with_end_punctuation_is_not_given_a_second_stop() {
		$this->assertSame( array( 'Why?', 'Because.' ), Sentences::from_html( 'Why?', '<p>Because.</p>' ) );
	}

	public function test_code_block_becomes_code_sample() {
		$out = Sentences::from_html( 'T', '<p>Before.</p><pre class="wp-block-code"><code>$a = 1;</code></pre><p>After.</p>' );
		$this->assertSame( array( 'T.', 'Before.', 'Code sample.', 'After.' ), $out );
	}

	public function test_consecutive_code_blocks_give_one_code_sample() {
		$out = Sentences::from_html( 'T', '<p>Before.</p><pre><code>a</code></pre><pre><code>b</code></pre><p>After.</p>' );
		$this->assertSame( array( 'T.', 'Before.', 'Code sample.', 'After.' ), $out );
	}

	public function test_inline_code_is_kept() {
		$this->assertSame( array( 'T.', 'Run npm test now.' ), Sentences::from_html( 'T', '<p>Run <code>npm test</code> now.</p>' ) );
	}

	public function test_images_embeds_scripts_and_own_block_are_dropped() {
		$html = '<figure><img src="a.png"><figcaption>Cap</figcaption></figure><iframe src="x"></iframe><script>x()</script><div class="wp-block-listen-to-this-post-player">Play</div><p>Kept.</p>';
		$this->assertSame( array( 'T.', 'Kept.' ), Sentences::from_html( 'T', $html ) );
	}

	public function test_long_sentence_is_split_at_commas_under_150_chars() {
		$long = str_repeat( 'word word word word, ', 40 ); // About 840 characters, no full stop.
		$out  = Sentences::from_html( 'T', "<p>$long</p>" );
		$this->assertGreaterThan( 5, count( $out ) );
		foreach ( $out as $s ) {
			$this->assertLessThanOrEqual( 150, mb_strlen( $s ) );
		}
		$this->assertSame( preg_replace( '/\s+/', ' ', trim( "T. $long" ) ), preg_replace( '/\s+/', ' ', implode( ' ', $out ) ) );
	}

	public function test_long_sentence_without_commas_is_split_at_spaces_under_150_chars() {
		$long = trim( str_repeat( 'alpha beta gamma delta ', 12 ) ) . '.'; // About 280 characters.
		$out  = Sentences::from_html( 'T', "<p>$long</p>" );
		$this->assertCount( 3, $out );
		foreach ( $out as $s ) {
			$this->assertLessThanOrEqual( 150, mb_strlen( $s ) );
		}
		$this->assertSame( "T. $long", implode( ' ', $out ) );
	}

	public function test_long_title_is_capped_like_the_content() {
		$title = trim( str_repeat( 'A very long title that keeps going ', 8 ) ); // About 280 characters, no stop.
		$out   = Sentences::from_html( $title, '<p>Body.</p>' );
		$this->assertSame( 'Body.', end( $out ) );
		$parts = array_slice( $out, 0, -1 );
		$this->assertGreaterThan( 1, count( $parts ) );
		foreach ( $parts as $s ) {
			$this->assertLessThanOrEqual( 150, mb_strlen( $s ) );
		}
		$this->assertSame( $title . '.', implode( ' ', $parts ) );
	}

	public function test_line_breaks_separate_lines() {
		$this->assertSame( array( 'T.', 'Line one.', 'Line two.' ), Sentences::from_html( 'T', '<p>Line one.<br>Line two.</p>' ) );
		$this->assertSame( array( 'T.', 'Roses are red violets are blue' ), Sentences::from_html( 'T', '<p>Roses are red<br />violets are blue</p>' ) );
	}

	public function test_form_and_navigation_elements_are_dropped() {
		$html = '<form><label>Email</label><input name="e"><button>Subscribe</button></form>'
			. '<nav><a href="/a">Previous post</a></nav>'
			. '<p>Kept.</p>'
			. '<select><option>One</option></select><textarea>Draft text</textarea>'
			. '<noscript>Enable JavaScript</noscript><template><p>Hidden</p></template>';
		$this->assertSame( array( 'T.', 'Kept.' ), Sentences::from_html( 'T', $html ) );
	}

	public function test_accordion_heading_inside_a_button_is_read() {
		$html = '<div class="wp-block-accordion"><div class="wp-block-accordion-item">'
			. '<h3 class="wp-block-accordion-heading"><button type="button" class="wp-block-accordion-heading__toggle">'
			. '<span class="wp-block-accordion-heading__toggle-title">What does it cost?</span>'
			. '</button></h3>'
			. '<div class="wp-block-accordion-panel"><p>Nothing at all.</p></div>'
			. '</div></div>';
		$this->assertSame( array( 'T.', 'What does it cost?', 'Nothing at all.' ), Sentences::from_html( 'T', $html ) );
	}

	public function test_cap_does_not_cut_inside_a_number_with_thousands_separators() {
		$text = trim( str_repeat( 'word ', 26 ) ) . ' paid $5,555,555.55 today and then more words follow to pass the limit.';
		$out  = Sentences::from_html( 'T', "<p>$text</p>" );
		$this->assertGreaterThan( 2, count( $out ) );
		$pieces = array_slice( $out, 1 );
		foreach ( $pieces as $s ) {
			$this->assertLessThanOrEqual( 150, mb_strlen( $s ) );
		}
		$this->assertCount( 1, preg_grep( '/\$5,555,555\.55/', $pieces ), implode( ' | ', $pieces ) );
		$this->assertSame( $text, implode( ' ', $pieces ) );
	}

	public function test_footnote_markers_are_dropped() {
		$core = '<p>The claim<sup data-fn="a1b2" class="fn"><a href="#a1b2" id="a1b2-link">1</a></sup> holds.</p>';
		$this->assertSame( array( 'T.', 'The claim holds.' ), Sentences::from_html( 'T', $core ) );
		$classic = '<p>An older plugin<sup class="fn">2</sup> marks it too.</p>';
		$this->assertSame( array( 'T.', 'An older plugin marks it too.' ), Sentences::from_html( 'T', $classic ) );
	}

	public function test_no_readable_text_returns_empty_array() {
		$this->assertSame( array(), Sentences::from_html( 'T', '<pre><code>x</code></pre><figure><img src="a.png"></figure>' ) );
	}

	public function test_abbreviations_and_decimals_do_not_split() {
		$this->assertSame( array( 'T.', 'Version 2.5 of e.g. PHP works.' ), Sentences::from_html( 'T', '<p>Version 2.5 of e.g. PHP works.</p>' ) );
	}

	public function test_sentences_split_on_stop_followed_by_capital_or_digit() {
		$this->assertSame(
			array( 'T.', 'One.', 'Two!', 'Three?', '4 more.' ),
			Sentences::from_html( 'T', '<p>One. Two! Three? 4 more.</p>' )
		);
	}

	public function test_listed_abbreviations_do_not_split() {
		$this->assertSame(
			array( 'T.', 'Ask Dr. Smith vs. Mr. Jones, etc. Then go.' ),
			Sentences::from_html( 'T', '<p>Ask Dr. Smith vs. Mr. Jones, etc. Then go.</p>' )
		);
	}

	public function test_list_items_are_separate_sentences() {
		$this->assertSame( array( 'T.', 'One', 'Two' ), Sentences::from_html( 'T', '<ul><li>One</li><li>Two</li></ul>' ) );
	}

	public function test_list_inside_blockquote_is_split_per_item() {
		$this->assertSame(
			array( 'T.', 'Intro.', 'One', 'Two' ),
			Sentences::from_html( 'T', '<blockquote><p>Intro.</p><ul><li>One</li><li>Two</li></ul></blockquote>' )
		);
	}

	public function test_a_web_address_is_read_as_its_host_name() {
		$out = Sentences::from_html( 'T', '<p>Get it at https://www.github.com/rtio/corner-ribbon?tab=readme#top – it is free.</p>' );
		$this->assertSame( array( 'T.', 'Get it at github.com – it is free.' ), $out );
	}

	public function test_punctuation_after_a_web_address_stays_in_the_sentence() {
		$out = Sentences::from_html( 'T', '<p>See (http://example.com/a/b). Then “https://example.org”. Done.</p>' );
		$this->assertSame( array( 'T.', 'See (example.com).', 'Then “example.org”.', 'Done.' ), $out );
	}
}
