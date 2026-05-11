# 한국 노래 맞히기 경쟁 게임 — 디자인 스펙

**작성일**: 2026-05-12
**작성자**: brainstorming 세션 기반
**상태**: 초안 (사용자 리뷰 대기)

> 이 문서는 **전체 제품 비전**이다. 첫 번째 구현 계획(implementation plan)은 **Phase 0 + Phase 1**만 다룬다. Phase 2~4 내용은 후속 spec/plan 사이클에서 재확인 후 진행한다.

---

## 1. 개요

국내 노래 일부분을 듣고 제목/가수를 맞히는 멀티플레이어 경쟁 웹 게임. PC 우선 반응형. 비공개 방과 공개 매칭을 모두 지원. 곡 데이터베이스는 1990–2026년 한국 가요 약 8,900곡으로 구축.

### 1.1 핵심 사용자 시나리오

- **친구끼리 즉석 대전**: 방 생성 → 코드 공유 → 입장 → 게임. 게스트 닉네임만으로 가능.
- **공개 매칭**: 로그인 후 "Play" → 랜덤 매칭 → 시즌 랭킹 누적.
- **팀전**: 로비에서 N팀으로 나눠 팀 단위 점수 경쟁.

### 1.2 기술 스택 (확정)

- **프론트엔드**: Next.js (App Router) + TypeScript + TailwindCSS + shadcn/ui
- **백엔드**: Supabase (Postgres + Auth + Realtime + Edge Functions)
- **호스팅**: Vercel (프론트) + Supabase (백엔드)
- **DB 구축 도구**: 별도 `scripts/db-build/` Node.js 스크립트
- **외부 API**: YouTube Data API v3, YouTube IFrame Player API, Claude API (alias/추가퀴즈 생성)

---

## 2. 게임 룰

### 2.1 멀티플레이어 모델

- **비공개 방 (Private Room)**: 호스트가 방 생성 → 6자리 코드 공유 → 친구 입장. Phase 1부터.
- **공개 매칭 (Public Matchmaking)**: 자동 매칭. 시즌 랭킹. Phase 3부터.

### 2.2 인증

- Google / Kakao / Naver OAuth + 게스트 (닉네임만).
- 게스트는 랭킹 미기록. 통계는 세션 내에서만.
- 자세한 사항은 §6 참조.

### 2.3 게임 방식 — 버저 (Buzzer) + 부분 점수

- 오디오 재생 중 가장 먼저 정답 입력한 사람이 슬롯 점유.
- 정답 슬롯 3종: **제목 (1점)**, **가수 (1점)**, **추가퀴즈 (1점, Phase 2+이고 곡에 등록된 경우만)**.
- 라운드 최대 점수 = 활성 슬롯 수 × 1점.
  - Phase 1: 최대 2점 (제목 + 가수). 추가퀴즈 미도입.
  - Phase 2+: 추가퀴즈 활성 + 곡에 등록된 라운드만 최대 3점, 그 외는 2점.
  - 정답 모드가 "제목만"이면 최대 1점, "가수만"이면 1점 등 호스트 설정에 따라 변동.
- **2등 0.5초 윈도우**: 1등이 슬롯을 채운 시점 + 0.5초 안에 들어온 정답은 0.5점.
- 3등 이후 정답은 0점 (기록은 남김).

### 2.4 라운드 / 게임 길이

- 한 라운드 **최대 30초**. 모든 슬롯이 채워지면 즉시 종료.
- 한 게임 기본 **15라운드** (호스트 조정 가능).
- 총 5~10분 정도.

### 2.5 스니펫 (재생 구간) 선택 규칙

| 난이도 | 시작 시점 |
|---|---|
| Easy | `most_replayed_start_sec`. NULL이면 60초. |
| Normal | `most_replayed_start_sec` (NULL이면 60초)에서 ±15초 랜덤. |
| Hard | (0초 ~ 영상 길이 - 30초) 범위에서 완전 랜덤. |
| Random | 매 라운드 난이도 자동 랜덤. |

**클램프 규칙**: 계산된 시작 시점은 항상 `[0, max(0, youtube_duration_sec - 5)]` 범위로 클램프. 짧은 영상(60초 미만)도 동작 보장. 30초 재생이 영상 끝을 넘으면 끝까지만 재생 후 라운드 종료.

영상은 완전 숨김 (오디오만). UI에는 "재생중" 인디케이터 + 진행바.

### 2.6 정답 판정 (서버 권위)

판정은 Edge Function `submit-answer`에서 수행. 클라이언트 시각 신뢰 안 함.

**정규화 로직** (게임 채점·DB alias 생성에 공유):
- 소문자 변환
- 모든 공백/구두점/괄호 제거
- 한글 자모 분해는 하지 않음
- 패키지 `packages/shared/normalize.ts`로 분리.

**매칭 로직**:
1. 정규화된 입력 == `title_normalized` OR any of `title_aliases[]` → 제목 슬롯 정답.
2. 정규화된 입력 == `artist_normalized` OR any of `artist_aliases[]` → 가수 슬롯 정답.
3. 추가퀴즈가 있는 경우 `extra_quiz.answer`(정규화 후)와 정확 매칭.
4. 1·2 정확 매칭 실패 시, 정규화된 입력과 canonical 사이 Levenshtein 거리 ≤ 1이면 정답 (오타 흡수). **추가퀴즈는 fuzzy 매칭 적용 안 함** (정확 매칭만).

### 2.7 정답 모드 (호스트 선택)

- 제목만 / 가수만 / 제목 + 가수 / 제목 + 가수 + 추가퀴즈.
- 모든 점수 동일 (각 1점). 슬롯 수만 차이.

### 2.8 곡 풀 (Pool) 선택 모드

- **원클릭 랜덤**: 활성화된 전체 DB에서 무작위.
- **커스텀**: 호스트가 슬라이더/체크박스로 설정.
  - Phase 1: 연도 범위만 (DB에 `year` 컬럼 있음).
  - Phase 4: 연도 + 장르 + 인기도 (DB에 `genre`, `popularity_rank` 컬럼 추가 후).

### 2.9 팀 모드 (Phase 2+)

- 로비 설정: `FFA (개인전)` 또는 `팀전`.
- 팀 수: 2~4팀. 팀 인원 균등하지 않아도 됨 (최소 1명/팀).
- 팀 구성: 자동 균등 / 호스트 수동 지정 / 플레이어 자율 선택.
- **팀전 점수 규칙**:
  - 슬롯 1등 정답 = 그 사람의 팀이 1점.
  - 0.5초 윈도우 내 다른 팀의 정답 = 그 팀이 0.5점.
  - 같은 팀의 후속 정답은 점수 없음 (슬롯 이미 점유).
- 게임 중 채팅 비활성 (정답 유출 방지). 결과 화면에서만 팀 채팅 활성.

---

## 3. 시스템 아키텍처

```
┌────────────────────────────────────────────────────┐
│  사용자 브라우저 (PC 우선, 반응형)                 │
│  Next.js (App Router) + TS + Tailwind              │
│  YouTube IFrame API (audio only, 영상 숨김)        │
└──────────────┬─────────────────────────────────────┘
               │
        ┌──────┴──────┐
        │             │
        ▼             ▼
┌──────────────┐  ┌────────────────────────────────┐
│  Vercel CDN  │  │  Supabase                      │
│  Static/SSR  │  │  ├ Postgres (songs, users, …)  │
└──────────────┘  │  ├ Auth (Google/Kakao/Naver)   │
                  │  ├ Realtime (방·게임 채널)     │
                  │  └ Edge Functions (서버권위:    │
                  │     정답검증, 타이밍, 점수계산) │
                  └────────────────────────────────┘

┌──────────────────────────────────────────┐
│  DB 구축 파이프라인 (별도 1회성 도구)    │
│  Node.js 스크립트 → Postgres에 적재      │
│  ├ 멜론/나무위키 차트 크롤링             │
│  ├ YouTube Data API 검색                 │
│  ├ most-replayed 스크래핑 (Playwright)   │
│  └ Claude API로 alias·추가퀴즈 생성      │
└──────────────────────────────────────────┘
```

### 3.1 서버 권위 원칙

- 정답 채점·타이밍 비교·점수 계산은 모두 Supabase Edge Function 안에서.
- 클라이언트의 직접 DB write는 RLS로 금지.
- 모든 Realtime broadcast는 서버 발신 → 클라이언트는 수신만.

### 3.2 Realtime 채널 구조

| 채널 | 용도 | 이벤트 |
|---|---|---|
| `room:{room_id}` | 로비 상태 sync | `player_joined`, `player_left`, `player_ready`, `team_assigned`, `settings_updated`, `game_starting` |
| `game:{game_id}` | 게임 중 sync | `round_start` (payload: video_id, start_sec, extra_quiz, server_start_at_ms), `slot_filled`, `round_end` (payload: 정답·승자·점수), `game_end` |
| `team:{game_id}:{team_id}` | 팀 채팅 (Phase 2~) | `chat_message` |
| `matchmaking:{queue_key}` | 공개매칭 큐 (Phase 3) | `matched` |

Presence: 각 방 채널에 presence 등록 → 30초 grace 후 자동 leave.

---

## 4. 데이터 모델 (Postgres)

### 4.1 `songs`

```
id                       uuid PK
title                    text
artist                   text
title_normalized         text
artist_normalized        text
title_aliases            text[]
artist_aliases           text[]
year                     int
youtube_video_id         text
youtube_duration_sec     int
most_replayed_start_sec  int  nullable
most_replayed_end_sec    int  nullable
extra_quizzes            jsonb     -- [{type, question, answer, source}, ...]
genre                    text      -- Phase 4
popularity_rank          int       -- Phase 4
ost_info                 jsonb     -- Phase 4
source_data              jsonb     -- 수집 메타 (디버깅용)
disabled                 boolean default false  -- 죽은 영상 등 비활성화
created_at, updated_at
```

인덱스: `(year)`, `(title_normalized)`, `(artist_normalized)`, GIN on `title_aliases`, `artist_aliases`.

### 4.2 `profiles`

```
id                uuid PK references auth.users(id)
nickname          text unique         -- 6~16자, 한글/영문/숫자
avatar_url        text nullable
linked_providers  jsonb               -- {google: "g_id", kakao: "k_id", naver: "n_id"}
created_at
```

게스트는 행 없음.

### 4.3 `rooms`

```
id                  uuid PK
code                text unique             -- 6자리 영숫자
host_id             uuid nullable           -- 로그인 호스트
host_guest_session  text nullable           -- 게스트 호스트
type                text                    -- 'private' | 'public'
status              text                    -- 'lobby' | 'in_game' | 'ended'
settings            jsonb                   -- round_count, max_duration_sec, year_range,
                                            --   genre, popularity, answer_mode, difficulty,
                                            --   mode ('ffa' | 'team'), team_count
created_at
```

CHECK: `host_id IS NOT NULL OR host_guest_session IS NOT NULL`.

### 4.4 `room_players`

```
id                uuid PK
room_id           uuid → rooms
user_id           uuid nullable
guest_session_id  text nullable
display_name      text
team_id           int nullable         -- 팀 모드일 때만
is_ready          bool default false
joined_at         timestamptz
left_at           timestamptz nullable
```

CHECK: `user_id IS NOT NULL OR guest_session_id IS NOT NULL`.

### 4.5 `games`

```
id           uuid PK
room_id      uuid → rooms
started_at   timestamptz
ended_at     timestamptz nullable
final_scores jsonb                    -- 최종 순위 스냅샷
```

### 4.6 `rounds`

```
id                       uuid PK
game_id                  uuid → games
round_index              int
song_id                  uuid → songs
snippet_start_sec        int
snippet_max_duration_sec int
started_at               timestamptz       -- 서버 기준 시각 ⭐ 0.5초 판정의 기준
ended_at                 timestamptz nullable
extra_quiz               jsonb nullable    -- 이 라운드 출제된 추가퀴즈
slot_winners             jsonb             -- {title: [...], artist: [...], extra: [...]}
```

### 4.7 `round_answers`

```
id                  uuid PK
round_id            uuid → rounds
room_player_id      uuid → room_players
slot                text                    -- 'title' | 'artist' | 'extra'
raw_input           text
matched             bool
points_awarded      numeric(2,1)            -- 0 / 0.5 / 1
server_received_at  timestamptz             -- ⭐ 판정 기준
```

### 4.8 Phase 2~4 추가 (개략)

```
seasons             (id, name, started_at, ended_at)
user_season_stats   (user_id, season_id, mmr, wins, losses, games_played, total_points)
matchmaking_queue   (user_id, requested_settings, requested_at)
friendships         (user_a, user_b, status, created_at)
game_events         (id, game_id, event_type, payload, occurred_at)   -- 모니터링용
```

### 4.9 Row Level Security (RLS)

- `songs`: 모두 SELECT.
- `profiles`: 모두 SELECT, UPDATE 본인만.
- `rooms` / `room_players`: 해당 방 참가자만 SELECT.
- `games` / `rounds`: 해당 게임 참가자만 SELECT.
- `round_answers`: 자기 답은 항상 SELECT 가능. 타인 답은 `rounds.ended_at IS NOT NULL` 후에만.
- 모든 INSERT/UPDATE/DELETE는 Edge Function의 `service_role`로만. 클라이언트 직접 쓰기 차단.

---

## 5. 게임 흐름 상세

### 5.1 라이프사이클

```
[홈] → [방 생성 or 코드 입장 or 공개매칭] → [로비]
   → 호스트 Start → [게임 진행 R1..RN] → [최종 결과] → [다시 / 로비 복귀]
```

### 5.2 라운드 시작 (서버 측 절차)

1. 다음 라운드 진입 시 Edge Function `start-next-round` 호출.
2. 방 설정의 곡 풀 필터로 후보 곡 선정 (이전 라운드와 중복 제외).
3. 난이도에 따라 `snippet_start_sec` 결정 (§2.5).
4. 곡의 `extra_quizzes`에서 가능한 항목 중 1개 랜덤 픽 (없으면 NULL).
5. `rounds` INSERT (`started_at = now()`).
6. `game:{game_id}` 채널에 `round_start` broadcast.
   - payload: `{round_index, video_id, start_sec, max_duration_sec, extra_quiz?, server_start_at_ms}`.

### 5.3 클라이언트 측 재생

- `round_start` 수신 즉시 YouTube IFrame 제어:
  - `player.cueVideoById({videoId, startSeconds})`.
  - `player.playVideo()`.
- `<iframe>`은 `position:absolute; width:0; height:0; visibility:hidden`. 사용자에게 픽셀 노출 X.
- 30초 후 자동 `pauseVideo()`.
- 광고 가드: IFrame state `unstarted`→`playing` 전이까지 기다리되, 5초 안에 전이 없으면 곡 skip 보고.

### 5.4 정답 제출 (Edge Function: `submit-answer`)

요청: `{round_id, slot_hint?, raw_input}` (slot_hint는 클라이언트가 어느 필드에서 보낸지 알림. 없어도 백엔드가 자동 판정).

처리:
1. 인증 확인 (게스트는 cookie `guest_session_id` + `room_player_id` 매칭).
2. 라운드 활성 확인 (`rounds.ended_at IS NULL` AND `now() < started_at + max_duration_sec`).
3. `normalizeForMatch(raw_input)`.
4. 슬롯별 매칭 시도 (§2.6).
5. 매칭 슬롯이 결정되면:
   - 슬롯이 비어 있음 → 1등. 1.0점. `slot_winners[slot]` 에 `{room_player_id, points: 1.0, t_ms: ...}` 추가. `close_at = now() + 500ms`.
   - 슬롯이 이미 1등 채워졌지만 `close_at` 이전 → 2등. 0.5점.
   - `close_at` 이후 → 0점 (기록은 남김).
6. `round_answers` INSERT (`server_received_at = now()`).
7. 슬롯 상태 변경 시 `slot_filled` broadcast.
8. 모든 활성 슬롯 채워졌으면 `rounds.ended_at = now()` + `round_end` broadcast.

**팀 모드**일 때:
- 1등은 그 사람의 팀이 슬롯 점유. 1.0점은 팀에 누적.
- 0.5초 윈도우 내 같은 팀 후속 정답은 0점 (이미 팀이 점유).
- 다른 팀이 0.5초 이내 정답이면 그 팀이 0.5점.

### 5.5 게임 종료

- 마지막 라운드 종료 후 `games.ended_at` set, `final_scores` 계산.
- `game_end` broadcast.
- 방 status를 `lobby`로 되돌림.

---

## 6. 인증 (Auth)

### 6.1 지원 방법

| 방법 | Supabase 지원 | Phase |
|---|---|---|
| Google OAuth | 네이티브 | Phase 2 |
| Kakao OAuth | 네이티브 | Phase 2 |
| Naver OAuth | ❌ 커스텀 OAuth 필요 | Phase 2 후반 / Phase 3 |
| 게스트 | 자체 구현 (cookie 기반) | Phase 1부터 |

### 6.2 Naver OAuth (커스텀 흐름)

```
1. /api/auth/naver/start  → Naver 인증 URL 리다이렉트
2. 사용자 동의 → /api/auth/naver/callback?code=...
3. 백엔드: code → access_token → /v1/nid/me (id, email, name)
4. Supabase admin client (service_role):
   - email로 user 조회. 없으면 createUser.
   - JWT 발급, HttpOnly cookie로 클라이언트 전달.
5. 이후 일반 Supabase 세션처럼 동작.
```

Naver는 이메일이 NULL일 수 있음. 그 경우 `naver_id`를 `profiles.linked_providers.naver`에 저장하고 이를 식별자로 사용.

### 6.3 게스트

- 첫 방문시 클라 UUID 발급, `guest_session_id` cookie (HttpOnly, 1년).
- 방 입장시 닉네임 입력 prompt → `room_players.display_name`.
- 랭킹 미기록 (Phase 3). 통계 세션 한정.

### 6.4 계정 병합

- 같은 이메일이면 같은 `auth.users` row (Supabase 기본).
- Naver는 이메일 없을 수 있어 수동 "다른 계정 연결" 버튼 제공 (로그인 상태에서).

### 6.5 신규 가입 닉네임 선택

- OAuth 첫 로그인 후 `/signup-nickname` 페이지 1회 강제.
- 6~16자, 한글/영문/숫자.
- 중복 방지: `profiles.nickname`에 unique 제약 + 비교는 **대소문자 무시** (`lower(nickname)` 인덱스).

---

## 7. DB 구축 파이프라인

### 7.1 단계

```
[Stage 1] 곡 목록 수집 (멜론 연간차트 + 가온 + 나무위키 "YYYY년 가요")
          → 01-fetch-chart-data.ts + 02-merge-and-dedupe.ts
[Stage 2] YouTube Data API 검색 → video_id, duration
          → 03-youtube-search.ts
[Stage 3] most-replayed 스크래핑 (Playwright, m.youtube.com)
          → 04-most-replayed.ts
[Stage 4] Alias 보강 (영문↔한글 음역, 공식 별칭, 띄어쓰기 변형)
          → 05-aliases.ts
[Stage 5] 추가퀴즈 생성 (E/F/G/H 자동 선정)
          → 06-extra-quizzes.ts
[Stage 6] 검수 어드민 (의심 case 사람 확인) — 웹 어드민 페이지로 진행
[Stage 7] Supabase 업로드 (검수 통과한 곡만 songs 테이블에 적재)
          → 07-upload-to-supabase.ts
```

### 7.2 디렉토리

```
scripts/
  db-build/
    01-fetch-chart-data.ts
    02-merge-and-dedupe.ts
    03-youtube-search.ts
    04-most-replayed.ts
    05-aliases.ts
    06-extra-quizzes.ts
    07-upload-to-supabase.ts
    lib/
      normalize.ts          # packages/shared 와 동기화
      youtube.ts
      claude.ts
      melon-scraper.ts
      namu-scraper.ts
    data/
      raw/                  # 중간 산출물 (gitignore)
      review_queue.json
```

### 7.3 정규화 라이브러리 공유

게임 채점 (Edge Function) 과 DB alias 생성이 **반드시 동일한 `normalizeForMatch` 함수**를 사용. `packages/shared/normalize.ts`로 분리하여 Edge Function·scripts 양쪽이 import.

### 7.4 Alias 생성 규칙 (강화)

| 종류 | 예시 | 포함 |
|---|---|---|
| 한↔영 공식 표기 | "Lilac" ↔ "라일락" | ✅ |
| 영문 → 한글 음역 다중 변형 | "Dynamite" → "다이너마이트", "다이나마이트", "다이나마잇" | ✅ |
| 띄어쓰기 변형 | "강남스타일" ↔ "강남 스타일" | ✅ (정규화로 흡수) |
| 괄호 안 부속 제거 | "라일락 (Lilac)" → 본명·부제목 모두 | ✅ |
| 공식 부제/대체 제목 | "Boy With Luv" ↔ "작은 것들을 위한 시" | ✅ |
| 흔한 오타 | Levenshtein ≤ 1 런타임 허용 | ✅ (DB 저장 X) |
| 가수 영문↔한글 공식명 | "방탄소년단" ↔ "BTS", "아이유" ↔ "IU" | ✅ |
| **약자/축약** | "BLACKPINK" → "블핑", "Dynamite" → "다마" | ❌ **명시적 제외** |
| **팬덤 약칭** | "투바투" 같은 임의 약칭 | ❌ |

Claude API 프롬프트에 약자 제외를 명시. 검수 단계에서 1차 확인.

### 7.5 추가퀴즈 생성 (E/F/G/H)

| 타입 | 출처 |
|---|---|
| E. 같은 가수 다른 히트곡 | DB 자체 query (artist 일치, year 차 ≤ 5) |
| F. OST 정보 | 나무위키 페이지 정규식 추출 (있는 곡만) |
| G. AI 자유 생성 | Claude API, 곡 컨텍스트 + 나무위키 발췌 |
| H. 곡마다 가능한 것 중 1~2개 자동 픽 | 곡당 `extra_quizzes` jsonb 배열에 저장 |

게임 중 라운드별로 곡의 `extra_quizzes`에서 1개 랜덤 픽.

### 7.6 비용·속도 추정

| 항목 | Phase 0 (1,000곡) | Phase 4 (8,900곡) |
|---|---|---|
| YouTube Data API | 10만 units. quota 10K/일 → 10일 분산 또는 multi-project | 89만 units → multi-project 풀 필요 |
| Playwright most-replayed | ~2~3시간 (랜덤 sleep 포함) | ~20시간 (분산 실행) |
| Claude API (alias) | Haiku ~$2 | ~$18 |
| Claude API (추가퀴즈) | Sonnet ~$15 | ~$130 |
| **합계** | ~$20 + 10일 | ~$170 + 3개월 분산 |

### 7.7 멱등성 & 재실행

- 곡별 status: `seed | yt_matched | replay_scraped | alias_done | quiz_done | reviewed | published`.
- 각 단계는 체크포인트 파일 (`data/raw/stage_N_progress.json`) 기록.
- 중단 후 재실행시 미처리 곡만 처리.

### 7.8 리스크 & 대응

| 리스크 | 대응 |
|---|---|
| YouTube API quota 부족 | Phase 0은 분산. Phase 4는 multi GCP project key 풀 |
| most-replayed 스크래핑 차단 | User-Agent rotation, 곡당 5~10초 random sleep, 실패시 NULL 허용 |
| YouTube 영상 오매칭 | 매칭 점수 < 임계치 곡은 review_queue → 사람 검수 |
| 멜론/나무위키 구조 변경 | 스크래퍼 모듈화, 일부 곡 누락 허용 |
| 곡 삭제/비공개 | 게임 시작 전 IFrame ping. 죽은 곡은 자동 `disabled` |

---

## 8. 프론트엔드 구조

### 8.1 라우트 맵

```
/                       홈
/play/create            방 생성
/play/join              방 코드 입장
/play/match             공개 매칭 큐 (Phase 3)
/room/[code]            로비 + 게임 (status로 UI 전환)
/profile                내 프로필 (Phase 2~)
/profile/[id]           타 유저 프로필 (Phase 2~)
/leaderboard            랭킹 (Phase 3)
/songs                  곡 DB 검색·자유재생 (Phase 4, optional)
/admin/songs            DB 검수 어드민 (개발자만)
/login                  로그인 (Phase 2~)
/signup-nickname        OAuth 첫 가입시 닉네임 선택
/legal/terms
/legal/privacy
/legal/copyright

API 라우트 (Edge Functions):
/api/auth/naver/start
/api/auth/naver/callback
/api/rooms/create
/api/rooms/[code]/join
/api/rooms/[code]/start
/api/rooms/[code]/settings
/api/rooms/[code]/team-assign       # 팀 모드
/api/rounds/[id]/submit             # ⭐ 정답 제출
```

### 8.2 게임 화면 레이아웃 (핵심)

```
┌─────────────────────────────────────────────────────────┐
│  Round 3 / 15           ⏱ 00:23 / 00:30                 │
├─────────────────────────────────────────────────────────┤
│            🎵  ████████░░░░░░░  (재생 진행바)            │
│                                                         │
│   [제목] ┌──────────────────────────┐ ✅ (정답 후 잠금) │
│         │ 라일락                     │                  │
│         └──────────────────────────┘                    │
│                                                         │
│   [가수] ┌──────────────────────────┐                   │
│         │ _커서_                     │                  │
│         └──────────────────────────┘                    │
│                                                         │
│   [추가] 이 곡과 같은 해 발매된 동일 가수 히트곡은?     │
│         ┌──────────────────────────┐                   │
│         │                            │                  │
│         └──────────────────────────┘                    │
│                                                         │
├─────────────────────────────────────────────────────────┤
│  순위판 (실시간):                                       │
│   1. 지수 ████████ 12.5  (방금 +1.0 제목)               │
│   2. 영민 █████    8.0                                  │
│   3. 나   ███      5.5                                  │
└─────────────────────────────────────────────────────────┘
```

- 입력 필드 동시 표시 (Tab 이동, Enter 제출).
- 슬롯 마감시 잠금 + 체크.
- 0.5초 윈도우 안 정답시 ✅+0.5 표시.

### 8.3 키보드 단축키

- `Tab` 필드 이동
- `Enter` 현재 필드 제출
- `Ctrl+R` 게임 종료 후 다시 시작
- `Esc` 게임 중 무시, 결과 화면에서만 로비 복귀

### 8.4 디자인 톤

- PC 우선, 다크 모드 기본.
- Tailwind + shadcn/ui (Radix).
- 입력 응답 < 50ms.
- 토스트 (sonner) for `slot_filled` 등.

### 8.5 반응형 정책

- 768px 이하: 입력 필드 세로 스택, 글자 크기↑.
- 모바일 단축키 안내 X. 가상 키보드 자동 표시.

### 8.6 팀 모드 UI

- 로비 참가자 목록을 팀별 그룹화 (팀 색상 배지).
- 게임 순위판은 팀 단위로 정렬, 팀 점수 + 팀원별 기여 표시.

---

## 9. 에러 처리 & 엣지 케이스

### 9.1 연결 끊김

| 시나리오 | 처리 |
|---|---|
| 로비 끊김 | Presence 자동 감지 → 30초 grace → 자동 leave |
| 게임 중 끊김 | 30초 grace. 재접속하면 채널 rejoin + 현재 라운드 상태 sync. 초과시 그 라운드 0점 |
| 호스트 끊김 | 30초 grace → 최초 입장자에게 호스트 이양 |
| 모두 끊김 | 5분 후 게임 자동 종료, `rooms.status = ended` |
| 라운드 끝나고 재접속 | 결과 화면만 표시, 점수 0 |

### 9.2 YouTube 영상 이슈

| 시나리오 | 처리 |
|---|---|
| 영상 비공개/삭제 | IFrame `onError` 감지 → 곡 즉시 skip + 재추첨, 그 곡 `disabled=true` |
| 영상 광고 | state 전이 감지 (`unstarted`→`playing`). 5초 안에 시작 안 되면 skip |
| 지역 차단 | 클라가 에러 보고. 임계치 누적시 자동 비활성화 |

### 9.3 안티치트

| 위협 | 대응 |
|---|---|
| Shazam 등 외부 인식 앱 | 본질적으로 막을 수 없음. 짧은 스니펫. 공개 매칭 랭킹전 한정 "안티-Shazam 모드" (피치 ±5% 시프트) 옵션 — Phase 3 |
| 클라 시각 조작 | 서버 권위 채점으로 차단 |
| 한 IP 게스트 다수 점유 | 한 방에 같은 IP 게스트 N개 이상 입장시 경고 — Phase 2~ |
| 다중계정 부스팅 | OAuth 필수 + IP/디바이스 fingerprint — Phase 3 |
| 매크로 (자동 입력) | 비현실적 응답시간(<100ms) 누적시 플래그 — Phase 3 |

---

## 10. 테스팅 전략

| 레이어 | 도구 | 범위 |
|---|---|---|
| 단위 테스트 | Vitest | 정규화, alias 매칭, 점수 계산, 스니펫 선택 |
| Edge Function | Supabase local + Vitest | submit-answer: 정답·오답·0.5초 윈도우·race |
| DB integration | Supabase local + 시드 | RLS, 외래키 cascade |
| E2E 핵심 흐름 | Playwright | 방 생성→입장→시작→1라운드→결과. 2개 브라우저 컨텍스트로 멀티플레이어 |
| 로드 테스트 (Phase 3) | k6 | 100방 × 5명 = 500 동시 |

서버 권위 채점 로직은 단위 테스트로 철저히. 0.5초 윈도우·동시 제출·슬롯 독립성 모두 커버.

---

## 11. 모니터링 (Phase 3+)

- Supabase 대시보드 (DB metrics)
- Vercel Analytics
- Sentry (프론트 + Edge Function 에러)
- `game_events` 테이블: 라운드별 응답시간·정답률·skip 비율

---

## 12. 법적 / 운영

### 12.1 저작권 입장

- YouTube 공식 임베드만 사용. 직접 mp3 호스팅 안 함.
- YouTube와 KOMCA 라이선스 관계는 YouTube 측이 책임.
- ⚠️ **영상 완전 숨김은 YouTube TOS의 회색지대** (플레이어 UI 방해 금지 조항). 음악 퀴즈 서비스 다수가 동일 운영 중이며 단속 사례는 드물지만 위험은 인지함. 최악 시 일부 영상 임베드 차단 가능.
- ⚠️ **most-replayed 스크래핑**은 비공식 API 사용. 1회 수집 후 DB 저장 방식이므로 런타임 영향 X.
- 가사 미저장 (저작권 회피).

### 12.2 필수 페이지

- `/legal/terms` 이용약관
- `/legal/privacy` 개인정보처리방침 (OAuth 검수 통과용 필수)
- `/legal/copyright` 저작권 정책 + 곡 삭제 요청 채널

### 12.3 광고 (Phase 3~)

- Google AdSense. 음악 퀴즈는 정책상 OK이나 저작권 신고 누적시 정지 위험. 대응 채널 운영 필수.

---

## 13. 단계별 출시 (Phased Rollout)

| Phase | 범위 | 목표 |
|---|---|---|
| **Phase 0** | DB 구축 도구 + 초기 DB 1,000곡 (예: 2010~2019) | 데이터 파이프라인 검증 |
| **Phase 1 (MVP)** | 비공개 방, 게스트만, 제목·가수, 기본 게임 진행 | 게임 코어 동작 검증 |
| **Phase 2** | OAuth(Google·Kakao), 프로필, 닉네임, 추가퀴즈, 팀 모드 | 사용자 정착 |
| **Phase 3** | Naver OAuth, 공개 매칭, 시즌·랭킹, 광고 도입 | 수익화 시작 |
| **Phase 4** | DB 전체 확장 (~8,900곡), 곡 풀 커스텀, 통계/히스토리, 자유재생 | 콘텐츠 완성 |

각 Phase는 별도 spec → plan → 구현 사이클. **첫 번째 구현 계획은 Phase 0 + Phase 1만 다룬다.**

---

## 14. 알려진 미결 사항 / 향후 결정

- 안티-Shazam 모드의 구체적 오디오 처리 방식 (Phase 3 결정)
- 시즌 길이·MMR 알고리즘 (Phase 3)
- 친구 시스템 (Phase 3 또는 4)
- 모바일 앱 (현재 범위 외)
- 다국어 (한국어만, 해외 노래 확장 시점에 재검토)
