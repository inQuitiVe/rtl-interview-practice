// JSON schemas for `claude -p --json-schema`. The gate derives pass/fail and plus points from the ids,
// so the model only classifies; it never decides the outcome itself.
const ids = { type: 'array', items: { type: 'string' } } as const;
const score = { type: 'integer', enum: [1, 2, 3, 4, 5] } as const;

export const whiteboardSchema = {
  type: 'object',
  properties: { missing: ids, satisfied: ids, observations: { type: 'string' } },
  required: ['missing', 'satisfied', 'observations'],
  additionalProperties: false,
} as const;

export const codeReviewSchema = {
  type: 'object',
  properties: { score, comments: { type: 'string' }, met: ids, unmet: ids },
  required: ['score', 'comments', 'met', 'unmet'],
  additionalProperties: false,
} as const;

export const discussionSchema = {
  type: 'object',
  properties: { score, feedback: { type: 'string' }, met: ids, unmet: ids },
  required: ['score', 'feedback', 'met', 'unmet'],
  additionalProperties: false,
} as const;
