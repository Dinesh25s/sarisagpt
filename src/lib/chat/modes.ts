export const modes = {
  Instant: {
    tokens: 1500,
    timeout: 10000,
    prompt: "Give a direct, concise answer.",
  },
  "Deep Think": {
    tokens: 8000,
    timeout: 60000,
    prompt: "Compare alternatives, check evidence and explain tradeoffs.",
  },
  Reasoning: {
    tokens: 8000,
    timeout: 60000,
    prompt:
      "Solve carefully. Give a verifiable explanation and conclusion, keeping private reasoning private.",
  },
  Coding: {
    tokens: 12000,
    timeout: 45000,
    prompt:
      "Provide runnable, secure code with language-tagged fences, assumptions and tests.",
  },
};
export type AnswerMode = keyof typeof modes;
export const choices = Object.keys(modes) as AnswerMode[];
