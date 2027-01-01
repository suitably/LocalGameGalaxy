import type { KniffelCategory, KniffelRules, KniffelScores } from './types';

// Returns the count of each die face (1-6)
const getCounts = (dice: number[]) => {
  const counts = Array(7).fill(0);
  dice.forEach((d) => counts[d]++);
  return counts;
};

// Sum of all dice
const getSum = (dice: number[]) => dice.reduce((a, b) => a + b, 0);

export const calculateUpperScore = (dice: number[], targetFace: number): number => {
  return dice.filter((d) => d === targetFace).length * targetFace;
};

export const calculateThreeOfAKind = (dice: number[]): number => {
  const counts = getCounts(dice);
  if (counts.some((c) => c >= 3)) {
    return getSum(dice);
  }
  return 0;
};

export const calculateFourOfAKind = (dice: number[]): number => {
  const counts = getCounts(dice);
  if (counts.some((c) => c >= 4)) {
    return getSum(dice);
  }
  return 0;
};

export const calculateFullHouse = (dice: number[]): number => {
  const counts = getCounts(dice);
  const hasThree = counts.some((c) => c === 3);
  const hasTwo = counts.some((c) => c === 2);

  // Five of a kind is no Full House; only the `international` joker scores it (below).
  if (hasThree && hasTwo) {
    return 25;
  }
  return 0;
};

export const calculateSmallStraight = (dice: number[]): number => {
  const uniqueFaces = Array.from(new Set(dice)).sort((a, b) => a - b);
  const str = uniqueFaces.join('');
  if (str.includes('1234') || str.includes('2345') || str.includes('3456')) {
    return 30;
  }
  return 0;
};

export const calculateLargeStraight = (dice: number[]): number => {
  const uniqueFaces = Array.from(new Set(dice)).sort((a, b) => a - b);
  const str = uniqueFaces.join('');
  if (str.includes('12345') || str.includes('23456')) {
    return 40;
  }
  return 0;
};

export const calculateKniffel = (dice: number[]): number => {
  const counts = getCounts(dice);
  if (counts.some((c) => c === 5)) {
    return 50;
  }
  return 0;
};

export const calculateChance = (dice: number[]): number => {
  return getSum(dice);
};

/** Points of each further Kniffel under the rules. */
export const kniffelBonusPoints = (rules: KniffelRules = 'kniffel'): number =>
  rules === 'international' ? 100 : 50;

/**
 * Scores the dice would give per category. `international`: a five of a kind is a joker for Full
 * House and the straights once the Kniffel box is filled, and only a scored 50 earns the bonus.
 */
export const evaluatePossibleScores = (
  dice: number[],
  rules: KniffelRules = 'kniffel',
  scores?: Pick<KniffelScores, 'kniffel'>,
): Record<KniffelCategory, number> => {
  const fiveOfAKind = calculateKniffel(dice) > 0;
  const joker = rules === 'international' && fiveOfAKind && scores?.kniffel != null;
  const bonusAllowed =
    rules !== 'international' || !scores || (scores.kniffel != null && scores.kniffel > 0);
  return {
    ones: calculateUpperScore(dice, 1),
    twos: calculateUpperScore(dice, 2),
    threes: calculateUpperScore(dice, 3),
    fours: calculateUpperScore(dice, 4),
    fives: calculateUpperScore(dice, 5),
    sixes: calculateUpperScore(dice, 6),
    three_of_a_kind: calculateThreeOfAKind(dice),
    four_of_a_kind: calculateFourOfAKind(dice),
    full_house: joker ? 25 : calculateFullHouse(dice),
    small_straight: joker ? 30 : calculateSmallStraight(dice),
    large_straight: joker ? 40 : calculateLargeStraight(dice),
    kniffel: calculateKniffel(dice),
    chance: calculateChance(dice),
    kniffel_bonus: fiveOfAKind && bonusAllowed ? kniffelBonusPoints(rules) : 0,
  };
};

const UPPER_FACES: Partial<Record<KniffelCategory, number>> = {
  ones: 1,
  twos: 2,
  threes: 3,
  fours: 4,
  fives: 5,
  sixes: 6,
};
const FIXED_SCORES: Partial<Record<KniffelCategory, number>> = {
  full_house: 25,
  small_straight: 30,
  large_straight: 40,
  kniffel: 50,
};

/** The scores real dice can give in a box, 0 (a strike) first; the bonus is counted, not scored. */
export const manualScores = (category: KniffelCategory): number[] => {
  if (category === 'kniffel_bonus') return [];
  const face = UPPER_FACES[category];
  if (face) return [0, 1, 2, 3, 4, 5].map((count) => count * face);
  const fixed = FIXED_SCORES[category];
  if (fixed) return [0, fixed];
  // Sum of five dice: 5 to 30.
  return [0, ...Array.from({ length: 26 }, (_, i) => i + 5)];
};

export const getUpperSectionSum = (scores: Record<string, number | null>): number => {
  const upperKeys = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];
  return upperKeys.reduce((sum, key) => sum + (scores[key] || 0), 0);
};

export const getUpperSectionBonus = (scores: Record<string, number | null>): number => {
  return getUpperSectionSum(scores) >= 63 ? 35 : 0;
};

export const getLowerSectionSum = (
  scores: Record<string, number | null>,
  rules: KniffelRules = 'kniffel',
): number => {
  const lowerKeys = [
    'three_of_a_kind',
    'four_of_a_kind',
    'full_house',
    'small_straight',
    'large_straight',
    'kniffel',
    'chance',
  ];
  const sum = lowerKeys.reduce((sum, key) => sum + (scores[key] || 0), 0);
  const bonusScore = (scores['kniffel_bonus'] || 0) * kniffelBonusPoints(rules);
  return sum + bonusScore;
};

export const getTotalScore = (
  scores: Record<string, number | null>,
  rules: KniffelRules = 'kniffel',
): number => {
  return (
    getUpperSectionSum(scores) + getUpperSectionBonus(scores) + getLowerSectionSum(scores, rules)
  );
};
