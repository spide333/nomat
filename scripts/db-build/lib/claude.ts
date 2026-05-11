import Anthropic from '@anthropic-ai/sdk';

let _client: Anthropic | null = null;

export function getAnthropic(): Anthropic {
  if (_client) return _client;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('ANTHROPIC_API_KEY not set');
  _client = new Anthropic({ apiKey: key });
  return _client;
}

export interface AliasResult {
  title_aliases: string[];
  artist_aliases: string[];
  artist_official_short_forms: string[];
}

const ALIAS_PROMPT_SYSTEM = `당신은 한국 가요 메타데이터 전문가다. 주어진 곡 제목과 가수 이름에 대해 게임에서 정답으로 인정되어도 좋을 별칭(alias)들을 나열한다.

규칙:
- 한↔영 공식 표기, 음역 변형(여러 개 OK), 공식 부제목, 띄어쓰기 변형을 포함한다.
- 약자/축약은 절대 포함하지 않는다 (예: BLACKPINK→블핑 ❌, Dynamite→다마 ❌).
- 가수 영문 공식명만 인정한다 (방탄소년단→BTS ✅), 팬덤 약칭은 ❌.
- 알 수 없는 곡이면 빈 배열을 반환한다. 추측하지 마라.
- 출력은 JSON만 (코드블록 금지).
형식:
{"title_aliases": [...], "artist_aliases": [...], "artist_official_short_forms": [...]}`;

export async function generateAliasesViaClaude(
  song: { title: string; artist: string; year: number },
): Promise<AliasResult> {
  const client = getAnthropic();
  const user = `곡: "${song.title}"\n가수: "${song.artist}"\n연도: ${song.year}`;
  const resp = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 600,
    system: ALIAS_PROMPT_SYSTEM,
    messages: [{ role: 'user', content: user }],
  });
  const text = resp.content
    .filter((c): c is Extract<typeof c, { type: 'text' }> => c.type === 'text')
    .map((c) => c.text)
    .join('');
  return parseAliasJson(text);
}

export function parseAliasJson(text: string): AliasResult {
  // Strip optional code fences as a safety net.
  const stripped = text.replace(/```json|```/g, '').trim();
  const obj = JSON.parse(stripped) as Partial<AliasResult>;
  return {
    title_aliases: Array.isArray(obj.title_aliases) ? obj.title_aliases.map(String) : [],
    artist_aliases: Array.isArray(obj.artist_aliases) ? obj.artist_aliases.map(String) : [],
    artist_official_short_forms: Array.isArray(obj.artist_official_short_forms)
      ? obj.artist_official_short_forms.map(String)
      : [],
  };
}

const QUIZ_PROMPT_SYSTEM = `당신은 한국 가요 트리비아 작가다. 주어진 곡 정보로 게임 추가퀴즈를 1개 만든다.

규칙:
- 정답은 매우 짧고 명확해야 한다 (단어 1~3개, 영문이거나 한국어 고유명사).
- 질문은 한 문장. 발매 연도/앨범명/작곡가/차트순위 같은 메타데이터 질문은 금지.
- 좋은 예: "이 곡이 OST로 쓰인 작품은?", "이 가수가 그해 음악방송에서 1위를 거머쥔 곡 중 같이 활동한 다른 멤버 출신 그룹은?".
- 알 수 없거나 만들 적당한 트리비아가 없으면 {"skip": true}를 반환한다.
- 출력은 JSON만.
형식: {"question": "...", "answer": "..."} 또는 {"skip": true}`;

export interface ClaudeExtraQuizResult {
  question?: string;
  answer?: string;
  skip?: boolean;
}

export async function generateExtraQuizViaClaude(song: {
  title: string;
  artist: string;
  year: number;
}): Promise<ClaudeExtraQuizResult> {
  const client = getAnthropic();
  const resp = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 300,
    system: QUIZ_PROMPT_SYSTEM,
    messages: [
      { role: 'user', content: `곡: "${song.title}" / 가수: "${song.artist}" / 연도: ${song.year}` },
    ],
  });
  const text = resp.content
    .filter((c): c is Extract<typeof c, { type: 'text' }> => c.type === 'text')
    .map((c) => c.text)
    .join('')
    .replace(/```json|```/g, '')
    .trim();
  const obj = JSON.parse(text) as ClaudeExtraQuizResult;
  return obj;
}
