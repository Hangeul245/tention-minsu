/**
 * Groq 무료 API (텍스트 전용). 영상을 볼 필요 없는 판단(후보 고르기 등)을 여기로 보내서
 * Gemini 무료 한도를 아낀다. GROQ_API_KEY 가 없으면 쓰지 않는다.
 */
const URL = "https://api.groq.com/openai/v1/chat/completions";

export const hasGroq = () => !!process.env.GROQ_API_KEY?.trim();

export async function groqJson<T>(prompt: string, shape: string): Promise<T> {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) throw new Error("GROQ_API_KEY 없음");
  const model = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: `반드시 JSON 객체 하나로만 답해. 형식: ${shape}` },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return JSON.parse(data.choices?.[0]?.message?.content ?? "{}") as T;
    }
    const err = `groq ${model} ${res.status}: ${(await res.text()).slice(0, 300)}`;
    if (res.status === 429 && attempt === 0) {
      await new Promise((r) => setTimeout(r, 20_000));
      continue;
    }
    throw new Error(err);
  }
  throw new Error("groq 실패");
}
