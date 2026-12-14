# プロジェクト仕様書 — Library Picker (picking-game)

> **プレイヤー向けのゲームルール・UIのこだわりは `GAME_RULES.md` が正。**  
> 本ファイルは実装者向けの技術仕様・アーキテクチャ要約です。食い違いがある場合は実装コードと `GAME_RULES.md` を優先し、ここを更新する。

- スタック: `Vite` + `React 18` + `TypeScript 5` + `Tailwind CSS`（UIオーバーレイ） + Canvas 2D（ゲーム描画）
- 依存: `react`, `react-dom`, `lucide-react`, `@supabase/supabase-js`（**依存のみ・コード未使用**）
- 開発起動: `npm run dev` → だいたい `http://localhost:5173`

---

## 1. ゲームの概要とコアループ

### ジャンル
図書館倉庫を舞台にした **ピッキング（お使い）レース**。プレイヤー1人 + CPU 1〜7体（既定7）が同じマップで同時に本を集める。

### モード（`GameMode`）
| モード | 決着 | 概要 |
|---|---|---|
| `raceToGoal`（クラシック） | `won` / `lost` | 全ピック後ゴール先着 |
| `lapAttack`（タイムアタック） | `timeUp` | 制限時間内の周回スコア勝負 |

### フェーズ
`Phase = 'start' | 'tutorial' | 'playing' | 'won' | 'lost' | 'timeUp'`

フロー:
1. `start`（`StartScreen`）: モード / 難易度 / CPU人数 / ピック目標数を選択。**スキル装備選択はない**（3種常時所持）
2. カウントダウン → `playing`（`step` ループ）
3. 結果（`ResultOverlay`）→ Enter / Space / R または「もう一度遊ぶ」で `resetGame`

### クリア / 敗北（クラシック）
- **勝利**: `currentTarget >= pickCount` かつプレイヤーがゴールセル到達
- **敗北**: いずれかの CPU が `reachedGoal`
- コインは結果画面の単発表示のみ（永続所持なし）

### タイムアタック
- 制限時間既定90秒（`LAP_ATTACK_TIME_LIMIT_MS`）
- リスト完走 → ホームカウンター前で↑長押し受け取り → 新リストで周回継続
- CPUも同様に周回（ゴール停止しない）
- スコア: `computeLapAttackScore()`（総ピック + 周回ボーナス）

---

## 2. プレイヤー仕様

### マップ・移動
- グリッド: `GRID_W=52` × `GRID_H=14`（ホーム11列 + 倉庫）。`TILE=36px`
- 4方向グリッド移動のみ。基準クールダウン `PLAYER_COOLDOWN_MS = 160`
- 入力: キーボード（矢印/WASD）+ タッチ D-pad。スキルは `1`/`2`/`3`（爆走/威圧/電波）
- 描画は `playerVisualRef` の `lerp` 補間

### ピッキング
- 対象棚隣接＋その方向長押しで `pickProgress` が2秒（`PICK_DURATION_MS`）で完了
- **CPUの `pickMs` も全難易度 2000ms**（難易度差は `stepMs` / ルート賢さ / 迷い率）

### スキル（3種すべて常時使用可）
プレイヤー状態は `PlayerSkillsState`（ゲージ3本並行、`activeId` で同時発動は1つのみ）。

| ID | 表示名 | 概要 |
|---|---|---|
| `SuperSpeed` | 爆走 | BFS自動疾走・無敵・着地衝撃波 |
| `PushThrough` | 威圧 | 5秒・前方半円ノックバック・移動1.3倍 |
| `JamSignal` | 電波 | 半径7・ガイド遮断＋混乱移動 |

- ゲージ充填: `SKILL_GAUGE_FILL_MS = 10000`
- `GameState.selectedSkill` はレガシー字段（チュートリアル等で残存）。プレイ本編の装備制限には使わない
- 妨害中のプレイヤーも `jamGuideHiddenMs > 0` で Wi-Fi×マーク表示（`App.tsx` → `jamStun`）

### ステータス
HP概念なし。`stun` / `knockback` / `knockbackImmuneMs` / `softPassThroughMs` / `jamGuideHiddenMs` 等で制御。

---

## 3. CPU・障害物

### AI
- BFS距離 + レーンフロー／混雑ペナルティの貪欲選択（`rivalPathStep`）
- 難易度 `stepMs`: 易394 / 普317 / 難246（`difficulty.ts`）
- タイムアタックではリスト完走後ホーム受け取りへ帰還し再周回

### スキルAI（簡易）
`tryUseRivalSkill`（`skills.ts`）: 単一ゲージ満タン時、移動1歩タイミングで確率発動。
- 近距離 → 威圧
- 中距離 → 電波（プレイヤーピック中は電波優先を弱め、簡易爆走寄り）
- それ以外 → 簡易爆走（約2.8秒の3倍速のみ、経路自動なし）
- 電波は進行中ピックをキャンセルしない（ガイド遮断・移動混乱／CPUの新規ピック開始抑止）
- 演出は `skillUsed` の `who:'rival'` + `triggerRivalSkillActivate`

### DEV専用
`import.meta.env.DEV` 時のみ `T` で最寄りCPU威圧強制（`debug.ts`）

### トラップ
- バナナの皮（強スリップ）
- 濡れ床（弱スリップ・手続き描画）
- 配置は `placeAllTraps`（共有スペーシング）

### フィーバー
- `feverRemainingMs` / `feverTriggered`（`GameState`）
- TA: 残り≤35秒で開始 / クラシック: 経過40秒 or 半分ピック
- 持続12秒、ピック時間×0.55（プレイヤー・CPU共通）
- 演出: 館内放送・トップバー `FEVER`・画面枠オレンジ・ピックゲージ暖色化

---

## 4. ホーム空間

- `HOME_COLS=11` がグリッド左端に組み込み（`home.ts`）
- アメニティPNG + カウンターPNG、床/壁/開口は `breakRoomBackground.ts`
- 受け取り床は倉庫コンクリート寄り色（継ぎ目パッチ済み）
- `TOP_DECOR_ROWS=0` / `LEFT_DECOR_COLS=0`（上部帯・左デコールは非表示。帯は将来用の手続き描画あり）

---

## 5. アーキテクチャ

| 役割 | 実装 |
|---|---|
| 状態の単一ソース | `GameState`（`constants.ts`） |
| ロジック更新 | 純粋関数 `step(state, input, dtMs)`（`engine.ts`） |
| イベント | `GameEvent[]` を戻り値で返す（Pub/Subなし） |
| 描画 | Canvas（`renderer.ts` + `App.tsx`）+ HTML HUD |
| 音声 | `audioManager` シングルトン |
| チュートリアル | `TutorialManager` クラスのみクラスベース |

- `rivals[i]` と `rivalSkills[i]` はインデックス対応（実行中に長さ変更しない）
- HUD同期は間引きあり（フェーズ遷移は即時）

---

## 6. 未実装・既知の制約

- セーブ / ランキング / Supabase 実使用
- スキン・ガチャ・永続育成
- マップ複数テーマ、トラップ種類追加
- CPU 8体以上（`MAX_CPU_COUNT=7` + パレット7色）
- `RaceProgressHud` は素朴な毎フレーム再レンダ（意図的ロールバック済み）
- プレイヤー-CPU / CPU-CPU 衝突ロジックがほぼ二重実装

`@deprecated` 関数（`isSpeedBoostActive` 等）は使わず現行APIを使うこと。

---

## 付録: 主要ファイル

| ファイル | 役割 |
|---|---|
| `src/App.tsx` | メインループ・入力・Canvas・UI合成 |
| `src/game/engine.ts` | `newGame` / `step` / CPU AI / 衝突 |
| `src/game/skills.ts` / `skillRuntime.ts` | スキル定義・発動・フレーム処理・CPU AI |
| `src/game/home.ts` / `breakRoomBackground.ts` | ホーム座標・床壁描画 |
| `src/game/difficulty.ts` | CPU難易度プリセット |
| `src/game/debug.ts` | DEV専用CPUスキル強制 |
| `src/components/ResultOverlay.tsx` | 結果画面（クラシック / TIME UP） |
| `GAME_RULES.md` | プレイヤー向け仕様・受け入れチェックリスト |

受け入れの通し確認項目は **`GAME_RULES.md` 末尾の「受け入れチェックリスト」** を使う。
