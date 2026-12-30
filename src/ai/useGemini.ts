import { useEffect, useState } from 'react';
import { basisOf, rememberAnswers, type GeminiAnswer } from './askGemini.js';
import type { AiState } from './business.js';

const answerFor = rememberAnswers();

/**
 * Gemini's own suggestions for these numbers. It is asked when the screen opens.
 * After that only on request: every question costs the owner of the key money.
 */
export function useGemini(state: AiState) {
  const [asked, setAsked] = useState(state);
  /** Null while Gemini is busy. */
  const [answer, setAnswer] = useState<GeminiAnswer | null>(null);

  useEffect(() => {
    let isShowing = true;
    setAnswer(null);
    answerFor(asked).then((given) => {
      if (isShowing) setAnswer(given);
    });
    return () => {
      isShowing = false;
    };
  }, [asked]);

  return {
    answer,
    /** Whether the numbers have changed since Gemini was asked. */
    isOutdated: basisOf(state) !== basisOf(asked),
    askAgain: () => setAsked({ ...state }),
  };
}
