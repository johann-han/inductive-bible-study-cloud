'use strict';

function extractCloudflareAssistantText(payload) {
  const candidates = [
    payload?.choices?.[0]?.message?.content,
    payload?.result?.choices?.[0]?.message?.content,
    payload?.result?.response,
    payload?.result?.output_text,
    payload?.output_text
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
    if (Array.isArray(candidate)) {
      const text = candidate
        .filter(part => part && typeof part === 'object' && typeof part.text === 'string' &&
          (part.type === 'text' || part.type == null))
        .map(part => part.text)
        .join(' ')
        .trim();
      if (text) return text;
    }
  }

  // Never fall back to a model's private reasoning field. Only final answer text
  // is suitable for display in the study guide.
  return '';
}

module.exports = { extractCloudflareAssistantText };
