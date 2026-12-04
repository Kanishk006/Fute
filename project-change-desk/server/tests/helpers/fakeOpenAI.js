// A stand-in for the OpenAI SDK client, so tests never call the real API.
// It records every request in `calls` and answers with whatever `respond`
// returns (or throws).
export function createFakeOpenAI() {
  const fake = {
    calls: [],
    respond: () => {
      throw new Error('fake OpenAI: no response configured');
    },
    responses: {
      create: async (params) => {
        fake.calls.push(params);
        return fake.respond(params);
      },
    },
  };
  return fake;
}

// Wraps a JSON answer the way the Responses API returns it.
export function aiResponse(body, { status = 'completed', usage } = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    status,
    model: 'gpt-test-model-2026',
    output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
    output_text: text,
    incomplete_details: status === 'incomplete' ? { reason: 'max_output_tokens' } : null,
    usage: usage ?? { input_tokens: 1200, output_tokens: 300, total_tokens: 1500 },
  };
}

const DEPARTMENTS_BY_FIELD = {
  'Entrance facade': ['Design', 'Marketing'],
  'Clubhouse area': ['Design', 'Construction', 'Finance'],
  'Sales gallery opening': ['Sales', 'Marketing', 'Operations'],
};

// A realistic, VALID answer: one assessment per detected change in the request.
export function validAnalysis(params, { additionalChanges = [], summary } = {}) {
  const { detectedChanges } = JSON.parse(params.input);
  return {
    summary: summary ?? `${detectedChanges.length} factual change(s) were found between the versions.`,
    assessments: detectedChanges.map((c) => ({
      changeId: c.id,
      affectedDepartments: DEPARTMENTS_BY_FIELD[c.field] ?? ['Design'],
      suggestedAction: `Review the change to ${c.field.toLowerCase()} and update affected materials.`,
      impactBasis: 'inferred',
      confidence: 0.8,
      uncertainty: null,
    })),
    additionalChanges,
  };
}
