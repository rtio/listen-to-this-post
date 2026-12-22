<?php
/**
 * Tells whether a post's text is in the language of the voice.
 *
 * @package ListenToThisPost
 */

namespace ListenToThisPost;

defined( 'ABSPATH' ) || exit;

/**
 * A word-count check, so a post in another language on an English site gets no English voice.
 */
class Language {

	/**
	 * Fewest words a text needs before it is judged. A shorter text counts as English.
	 */
	const MIN_WORDS = 12;

	/**
	 * Fewest words before the share of English words is judged. A shorter text has too few words
	 * for a share to mean much, so it fails only when it has no common English word at all.
	 */
	const MIN_WORDS_FOR_SHARE = 30;

	/**
	 * Smallest share of common English words in an English text. Running English text has about
	 * 0.25 to 0.4 with this list; Portuguese, Spanish, French, German and Italian stay near zero.
	 */
	const MIN_SHARE = 0.08;

	/**
	 * Common English words. Words that are also common in another European language
	 * (a, as, do, no, me, in, on, i, an, or) are left out.
	 */
	const ENGLISH_WORDS = array( 'the', 'and', 'of', 'to', 'is', 'that', 'it', 'for', 'with', 'you', 'this', 'was', 'are', 'be', 'have', 'not', 'but', 'they', 'from', 'by', 'we', 'can', 'your', 'which', 'there', 'been', 'would', 'what', 'when', 'will', 'about', 'if', 'my', 'at', 'he', 'she', 'his', 'her', 'their', 'has', 'had', 'were', 'just', 'than', 'then', 'them', 'these', 'how', 'its' );

	/**
	 * Whether the sentences read as English.
	 *
	 * @param string[] $sentences Sentences as Sentences returns them.
	 */
	public static function looks_english( array $sentences ): bool {
		$text = implode( ' ', array_diff( $sentences, array( Sentences::CODE_SAMPLE ) ) );
		preg_match_all( '/\p{L}+/u', mb_strtolower( $text ), $matches );
		$words = $matches[0];
		if ( count( $words ) < self::MIN_WORDS ) {
			return true;
		}
		$english = count( array_intersect( $words, self::ENGLISH_WORDS ) );
		if ( count( $words ) < self::MIN_WORDS_FOR_SHARE ) {
			return $english > 0;
		}
		return $english / count( $words ) >= self::MIN_SHARE;
	}
}
