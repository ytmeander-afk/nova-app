function buildNaturalFallback(userText, aiName = 'ROX ai', statusCode = null, region = 'Oakdale, MN, USA') {
  const clean = (userText || '').trim().toLowerCase();
  const statusNote = statusCode ? ` (connection returned ${statusCode})` : '';

  if (/\b(sad|down|upset|lonely|depressed|tired|overwhelmed|hurting|crying)\b/.test(clean)) {
    return `I'm really sorry you're carrying that right now${statusNote}. You don't have to force a big plan tonight—if you want to vent about what triggered it, we can talk it through, or I can help you set a tiny low-pressure next step. What's weighing on you most?`;
  }
  if (/^(hi|hey|hello|yo|sup|good morning|good evening)\b/.test(clean)) {
    return `Hey—good to hear from you${statusNote}. How is your day feeling in ${region}?`;
  }
  if (/\b(weather|news|score|price|stock|today|tonight|forecast)\b/.test(clean)) {
    return `I couldn't pull live web results just now${statusNote}, so I don't want to guess on real-time numbers. Once your API key or /api/chat route is active, I can check live sources—or if you want, tell me what you're planning and we can work around it.`;
  }
  return `I'm here with you${statusNote}, though my live model connection didn't come through on that turn. Check Settings → API & Proxy (or your Vercel GEMINI_API_KEY) to restore full replies—in the meantime, what are you trying to figure out?`;
}

async function sendToROX({ messages, aiName, personaPrompt, model, webGrounding, useProxy, apiKey, region }) {
  const nowStr = new Date().toLocaleString('en-US', { dateStyle: 'full', timeStyle: 'short' });
  const systemInstruction = [
    personaPrompt,
    `Your name is ${aiName}. Current local time: ${nowStr}. User region: ${region}.`,
    'Speak naturally like a thoughtful collaborator—never robotic, never scripted, and never use canned search-error templates for emotions.'
  ].join(' ');

  const contents = messages.slice(-20).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.text }]
  }));

  const body = {
    model: model || 'gemini-3.5-flash-lite',
    systemInstruction,
    contents,
    webGrounding: Boolean(webGrounding)
  };

  try {
    let res;
    if (useProxy) {
      res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
    } else {
      if (!apiKey) {
        return { text: buildNaturalFallback(messages[messages.length - 1]?.text, aiName, 'no-key', region), sources: [] };
      }
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(body.model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const payload = {
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents,
        ...(webGrounding ? { tools: [{ google_search: {} }] } : {})
      };
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }

    if (!res.ok) {
      return { text: buildNaturalFallback(messages[messages.length - 1]?.text, aiName, res.status, region), sources: [] };
    }

    const data = await res.json();
    const candidate = data?.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('').trim();
    const chunks = candidate?.groundingMetadata?.groundingChunks || [];
    const sources = chunks.map((c) => c.web).filter((w) => w && w.uri).map((w) => ({ title: w.title || w.uri, uri: w.uri }));

    return { text: text || buildNaturalFallback(messages[messages.length - 1]?.text, aiName, 'empty', region), sources };
  } catch {
    return { text: buildNaturalFallback(messages[messages.length - 1]?.text, aiName, 'network', region), sources: [] };
  }
}
