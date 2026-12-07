// How much each signal counts in the For You score. One source for both the
// score Stream ranks with (lib/for-you.ts) and the app's own explanations of it
// ("Why you're seeing this", the Your For You page, Behind the scenes).
export const WEIGHTS = {
  likes: 1,
  comments: 3,
  shares: 4,
  saves: 2,
  preference: 4, // "Show more / less" (`preference_score`)
  interest: 2, // your interests (`interest_score`)
  watch: 3, // seconds watched per play
  finish: 4, // share of plays watched to the end
  rewatch: 2, // rewatches per play
  follow: 0.5, // creator affinity: the whole score × (1 + 0.5 × affinity)
} as const;

/** What a finished video adds to each of its tags in your interests (Stream keeps them as -1..1). */
export const FINISH_BOOST = 0.15;
