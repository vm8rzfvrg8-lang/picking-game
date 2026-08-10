# プロジェクト仕様書 — Library Picker (picking-game)

> **重要な前提**: このプロジェクトは **Unity ではなく、React 18 + TypeScript + HTML Canvas 2D** で実装された Web ゲームです。
> `GameManager` / `PlayerController` / `EnemyAI` / `ScriptableObject` のような Unity 用語に対応するクラスは存在しませんが、
> 役割としては近い構造（純粋関数の状態マシン + Canvas レンダラー + React UI オーバーレイ）を持っています。
> 以下では実際のファイル・関数名で対応関係を示します。

- スタック: `Vite` + `React 18` + `TypeScript 5` + `Tailwind CSS`（UIオーバーレイ用） + Canvas 2D（ゲーム描画用）
- 依存: `react`, `react-dom`, `lucide-react`（アイコン）, `@supabase/supabase-js`（**依存として存在するが未使用** — grep で参照ゼロ）
- 言語: コード内コメント・UI文言は日本語中心

---

## 1. ゲームの概要とコアループ

### ジャンル
図書館倉庫を舞台にした **「ピッキング（お使い）レース」**。プレイヤー1人 + CPU 1〜7体（デフォルト7体）が同時に、指定された本棚を順番通りに回収し、ゴール（シャッター）へ先着することを競う。

### クリア条件 / 敗北条件
`src/game/engine.ts` の `step()` 関数末尾で判定：

```166:180:src/game/constants.ts
// GameState の主要フィールド抜粋
currentTarget: number;   // 何冊目まで完了したか
pickCount: number;       // 目標冊数（5/10/15/20/25/30 から選択、既定10）
phase: Phase;            // 'start' | 'tutorial' | 'playing' | 'won' | 'lost'
finishOrder: Array<...>; // ゴール到達順
```

- **勝利 (`won`)**: `currentTarget >= pickCount` かつ プレイヤーがゴールセル (`isGoalCell`) に到達
- **敗北 (`lost`)**: いずれかの CPU (`rival.reachedGoal`) が先にゴール条件を満たした
- ランクは `finishOrder` の到達順から算出（`src/game/result.ts` の `computePlayerRank`）。コインは `rankBonusCoins(rank) + maxPickCombo * 10`（`computeTotalCoins`）。

### ステージ開始から終了までのフロー
1. **`start`**（`StartScreen.tsx`）: 難易度 (easy/normal/hard) / CPU人数 (1–7) / ピック目標数 (5–30) / 装備スキル（3種から1つ）を選択
2. **`beginGame()`**（`App.tsx`）→ `newGame()` でシード生成・マップ生成・スポーン割当 → `startPlaying()` で `phase: 'playing'` に
3. **カウントダウン**（`startRaceCountdown()`）: 3→2→1→GO を `setTimeout` チェーンで表示、GO まで `countdownActiveRef` が真＝入力・シミュレーション停止
4. **`playing`**: メインループ (`useAnimationFrame`) が毎フレーム `step(game, input, dtMs)` を呼び、状態を不変更新。プレイヤー入力・CPU AI・衝突・ノックバック・トラップ・スキルを一括処理
5. **`won` / `lost`**: `ResultOverlay.tsx` を表示。BGM フェードアウト (`fadeOutBgm`)、ランク・最大コンボ・コインをカウントアップ表示
6. **`もう一度遊ぶ`** → `resetGame()` で新シードから再生成

チュートリアルは別フローで、`enterTutorial()` → `phase: 'tutorial'` → `TutorialManager`（後述）が5ステップを順に進行。

---

## 2. プレイヤーの仕様と操作体系

### 移動ロジック
**グリッド移動**（タイルベース）。自由移動ではない。

- マップは `GRID_W=75 × GRID_H=14` のタイル配列（`src/game/grid.ts`）。1マス = 論理単位1、描画は `TILE=36px`。
- プレイヤー座標 `player.x, player.y` は整数グリッド座標。移動は隣接4方向（`up/down/left/right`）への1マス移動のみ。
- **入力方式**: キーボード（矢印キー / WASD、`useKeyboardInput.ts`）+ タッチ D-pad（`MobileControls.tsx`、円形パッドの角度判定）。両方を `dir = touchDirRef.current ?? kb.dir` で統合。
- **移動クールダウン**: `PLAYER_COOLDOWN_MS = 130ms` を基準に、スキル（後述）やコンボ (`getComboMoveCooldown`) で短縮。`moveCdRef` にmsを積算し、閾値を超えたら1マス進める（`App.tsx` メインループ内）。
- **視覚的な滑らかさ**: 論理座標は1マス単位でジャンプするが、描画位置は `playerVisualRef` を毎フレーム `lerp()` で論理座標へ追従させる補間表示（`src/game/anim.ts` の `lerp`）。ノックバック中は補間速度を上げて追従を早める。
- **壁・棚には無音で衝突**（`// Blocked by shelf/wall: silent (no bump)` — `engine.ts` L1851）。CPU・プレイヤー同士の衝突のみ音・エフェクトが発生。

### ピッキング（収集）操作
- 対象棚 (`targets[currentTarget]`) に隣接した状態で、**その棚の方向へ移動キーを押し続ける**と `isPickInput()` が真になり `pick: true` が送られる。
- `PICK_DURATION_MS = 2000ms` かけてゲージ (`pickProgress` 0→1) が満ちると完了。離すと即キャンセル（`pickCancel` イベント）。
- CPU は `DifficultyConfig.pickMs`（easy 4300ms / normal 3500ms / hard 2550ms）でピック時間が異なる。

### コアスキル（3種、`src/game/skills.ts`）
`SkillType` enum: `SuperSpeed`（無双疾走） / `PushThrough`（覇道威圧） / `JamSignal`（電波狂乱）。開始画面で1つを選択し、試合中は選択したスキルのみ使用可能。

ゲージは `SKILL_GAUGE_FILL_MS = 10000ms` で自動満タン（`tickSkills` が毎フレーム加算）。満タン時 `useSkill()` で発動。

#### ① 無双疾走 (SuperSpeed) — 最も複雑な実装
```263:284:src/game/skills.ts
function applySuperSpeedSkill(state: GameState): SkillUseResult {
  const path = buildPathToCurrentTarget(state); // BFS経路
  ...
  musouRunPath: path, musouRunIndex: 0, musouStepAccum: 0,
  skills: { activeId: SuperSpeed, activeRemainingMs: 999999 } // 完了までタイマー停止
}
```
- 発動時、現在のピック対象棚まで **BFS最短経路**（`buildPathToCurrentTarget` → `bfsPath`）を計算し `musouRunPath` にセット。
- `stepMusouRun()`（`src/game/skillRuntime.ts`）が毎フレーム、`PLAYER_COOLDOWN_MS / SKILL_MUSOU_SPEED_MULT(=3)` 間隔でパスを1マスずつ自動移動。**手動入力は無効化**（`!isMusouRunning(s) && input.dir` のガードで通常移動をブロック）。
- **完全無敵 + 衝突した敵は問答無用でランダムノックバック**: `applyCollision()` 内 `isMusouRunning(s)` 分岐で、プレイヤー位置は固定し敵を `applyRandomKnockbackToTarget()` で吹き飛ばす（自分はダメージ・スタン0）。
- **経路上の敵の自動排除**: `stepMusouRun` のループ内で移動先に敵がいれば `applyRandomKnockbackToTarget` を先行実行。
- **バナナ皮を自動でスキップ**（`clearBananaAt` で踏んでもフェードのみ、スリップしない）。
- **到達時に衝撃波**: `applyMusouArrivalShockwave()` — 中心から半径2マス (`MUSOU_SHOCKWAVE_RADIUS=2`) 以内の敵全員に、距離5マス (`MUSOU_SHOCKWAVE_KB_DISTANCE=5`) の放射状ノックバック (`buildRadialKnockbackState`)、780ms滞空 (`MUSOU_SHOCKWAVE_KB_DURATION_MS`)。
- **ノックバック → スタン**: 飛ばされた敵は空中中はスタン0（無敵アニメーション扱い）、**着地時に `AIRBORNE_LANDING_STUN_MS = 1000ms` の地上スタン**が付与される（`knockback.ts` `tickKnockbackEntity`）。
- **VFX**: `src/game/musouVisual.ts` で残像 (`drawMusouAfterimages`)・ダッシュオーラ (`drawMusouDashAura`)、到達時の多層リング/フラッシュ/パーティクル (`triggerMusouArrival`)。
- 完了後 `completeMusouRun()` で `musouFadeMs = SKILL_MUSOU_FADE_MS(=600ms)` のフェード状態に入り、この間も `isMusouActive()` は真（速度ボーナス表示等に使用）。

#### ② 覇道威圧 (PushThrough)
- 5秒間 (`durationMs: 5000`) 、プレイヤーの前方半円（`isInHadouArc`、facing方向 + 左右、半径2マス）内の敵に**継続的にランダムノックバック**を与える（`stepHadouEffects` を毎フレーム呼ぶ）。
- 移動速度も `SKILL_HADOU_SPEED_MULT = 1.3倍` になる（`getPlayerMoveCooldown`）。
- 衝突処理 (`applyCollision`) 内でも最優先分岐（`playerPushThrough` チェック）として扱われ、通常の当たり判定ルールを無視して敵を吹き飛ばす。

#### ③ 電波狂乱 (JamSignal)
- 即時発動（`durationMs: 0`）。使用者中心、半径7マス (`SKILL_JAM_RADIUS=7`) 以内の全敵に `jamGuideHiddenMs = SKILL_JAM_GUIDE_HIDDEN_MS(=5000ms)` を付与。
- 効果中の敵はピック対象棚への誘導ロジックを失い、`rivalJamConfusedStep()` に切り替わる：38% (`SKILL_JAM_CONFUSED_STOP_CHANCE`) の確率で停止、それ以外はランダム方向へ1マス移動。
- 発動中にピック中だった敵は即キャンセル。

### ステータス管理
HP・体力ゲージのような「ダメージ値」の概念は**存在しない**（衝突してもHPは減らず、ノックバック＋一時スタンのみ）。管理されている状態値：

| フィールド | 説明 |
|---|---|
| `player.stun` / `rival.stun` | 行動不能タイマー(ms)。衝突・逆走ペナルティ・空中着地で加算 |
| `player.knockback` / `rival.knockback` | `KnockbackState`（方向・速度・残距離・滞空フラグ等）。null=通常状態 |
| `player.knockbackImmuneMs` | ランダムノックバック直後の無敵猶予（連続ヒット防止） |
| `skills: SkillState` (`{gaugeMs, activeId, activeRemainingMs}`) | スキルゲージ・発動状態 |
| `pickCombo` / `maxPickCombo` | 連続ピック成功のコンボ数。5秒 (`COMBO_WINDOW_MS`) 以内に次のピックを決めると継続、移動速度が最大1.43倍 (`COMBO_COOLDOWN_MULT`) まで上昇 |

「移動速度」は固定値ではなく、`PLAYER_COOLDOWN_MS` を基準に **スキル倍率 × コンボ倍率** を掛け合わせた動的なクールダウン値として管理される（`getComboMoveCooldown(getPlayerMoveCooldown(...))`）。

---

## 3. 敵（エネミー）と障害物の仕様

### 敵AIロジック（CPU、`RivalEntity`、`src/game/engine.ts`）
Unity的な「NavMeshAgent」等は使わず、**独自BFS + スコアリングによる貪欲法**。

1. **経路決定**: 現在のピック対象棚に隣接する4マスそれぞれからBFS距離マップを計算し (`pickShelfApproachDistMap`)、CPU毎の乱数バイアス (`routeSeed`) で最も近い進入経路を選択。全ピック完了後はゴールセルへの `pickGoalDistMap`。
2. **移動候補のスコアリング** (`scoreMoveCandidate`): 隣接4マスをBFS距離 + 以下のペナルティ/ボーナスで採点：
   - 順路（レーンフロー）に沿う移動は `-cpu.flowBonus`、逆走は `+cpu.wrongWayPenalty`
   - 直前の移動方向継続で `-0.15`、向いている方向なら `-0.05`
   - 混雑度 (`crowdPenaltyAt`): 他キャラが同マスなら`+2.5`、隣接マスなら`+0.8`、プレイヤーが目的マスなら`+3`
   - CPU毎の `routeSeed` による分散（同じ目的地でも経路がばらける）
3. **タイブレーク**: スコア差0.3以内の候補から `(id + elapsed/400 + routeSeed*10) % 候補数` で決定的だが分散した選択。
4. **移動間隔**: `DifficultyConfig.stepMs`（easy 720ms / normal 580ms / hard 450ms）ごとに1マス。easyのみ `hesitateChance=0.14` で毎ステップ14%停止。
5. **スタック検知・脱出**: `RIVAL_STUCK_DETECT_MS=460ms` 進めないと `unstickMovesLeft` をセットし強制サイドステップ。狭い通路 (`isNarrowCorridorCell`) では後退を優先。
6. **押し合いデッドロック**: 同じブロッカーに `RIVAL_PUSH_STUCK_MS=200ms` 押され続けると同様に脱出行動へ。
7. **CPU同士の衝突**もプレイヤー-CPU衝突と**全く同じルール**（`applyRivalRivalCollision` が `applyCollision` と対称構造）: 逆走側はノックバック、順方向優先側が押し出す、スキル（覇道威圧等）は同様に適用。
8. **チュートリアル専用AI**: `tutorialRivalActive` 中は `tutorialRivalPatrolDir()` によるレーン内往復パトロールのみ（棚を取りに行かない、衝突演習用）。

### 敵のスポーン規則
- `assignStartSpawns()`（`levelgen.ts`）: スタートホール列 (`x = START_LINE_X`) に、プレイヤー+CPU人数を縦に等間隔配置。既に使用中のY座標は近傍にずらす。
- 各CPUは `createRivalEntity()` で個別の `targets`（ピック対象リスト）と `routeSeed` を持つ。ピック対象は棚候補からランダムに `pickCount` 個抜き出し、棚番号順にソート（`assignTargets`）。**CPU毎に別々の抽選**（同じ棚を目指すとは限らない）。
- CPU数は `MIN_CPU_COUNT=1` 〜 `MAX_CPU_COUNT=7`（開始画面で選択）。

### 障害物（トラップ）
現状1種類のみ実装：**バナナの皮** (`src/game/traps.ts`)。

- `BANANA_PEEL_COUNT = 12` 個、メイン通路/サブ通路上のセルにシード決定的に配置（`placeBananaPeels`）。同士 `spacing=3` マス以上離す。
- 踏むと `BANANA_SLIP_FORCE=7.5` の強い滑りノックバック（`BANANA_SLIP_DURATION_MS=520ms`、`isAirborne=true`）が最後の移動方向に発生。
- 踏んだ皮は `BANANA_PEEL_FADE_MS=180ms` でフェード＆スライド消滅（再利用不可、リポップなし）。
- 無双疾走中は自動で無害化（`tryMusouBananaPass`）、覇道威圧のアーク内の皮も自動で消せる。

---

## 4. ローグライク要素と成長・カスタマイズシステム

**現状、このカテゴリの実装はコードベース内に一切存在しません。** 明示的に確認した内容：

- パーツ（頭・体・足）を組み替えるようなキャラカスタマイズ構造：**未実装**
- ガチャ / 抽選による装備・キャラ取得システム：**未実装**
- Unity の `ScriptableObject` に相当するデータアセット定義：**該当なし**（TypeScriptの `const` オブジェクト/enumで全データをコード内に直接定義。例: `SKILL_DEFINITIONS`, `RIVAL_PALETTE`, `DIFFICULTY_PRESETS`）
- セーブデータ / 永続化：**未実装**（`localStorage`, `IndexedDB`, Supabase 等への保存コードなし。`@supabase/supabase-js` は `package.json` に依存として存在するが、コード内で import/使用されている箇所はゼロ — 導入予定だが未着手と推測される）
- 報酬として「コイン」(`computeTotalCoins`) は結果画面に表示されるが、**次回プレイに引き継がれる永続所持金ではない**（毎回0からの単発表示、フォーマットのみ）

現在キャラの見た目に変化を与えている唯一の要素は：
- スキル選択（3種、見た目差分なし、色のみ `SKILL_THEME` でボタンの配色が変わる）
- CPUの体色は `RIVAL_PALETTE`（7色固定パレット、`rival.id % 7` で決定論的に割当）、プレイヤーは常に青固定 (`PALETTE.uiBlue`)

**将来ローグライク要素を追加する場合の設計余地**: `GameState` にプレイヤー/CPUの見た目・スキルを持たせる構造は既にあるため（`selectedSkill`, `RIVAL_PALETTE` のインデックス割当など）、装備データを `SKILL_DEFINITIONS` 的な静的レコード＋プレイヤーの所持状態フィールドとして `GameState` に追加する形は既存アーキテクチャと自然に整合する。

---

## 5. アーキテクチャとデータ構造

### 全体構造（Unity概念との対応イメージ）

| Unity的役割 | 本プロジェクトでの対応 |
|---|---|
| GameManager（シングルトン） | **存在しない**。代わりに `App.tsx` の1関数コンポーネントが唯一の状態保有者（`useState<GameState>`）。シングルトンパターンは使われていない |
| ゲームロジック更新（`Update()`） | `src/game/engine.ts` の純粋関数 `step(state, input, dtMs): StepResult`。副作用なし、`{...state}` による不変更新で新しい `GameState` を返す |
| PlayerController / EnemyAI (MonoBehaviour) | ロジックは全て `engine.ts` 内の関数群（`applyRivalMovementStep`, `rivalPathStep` 等）。描画は `App.tsx` の `drawSmoothEntities()` と `src/game/renderer.ts` |
| Animator / VFX Manager | `src/game/vfx.ts`（パーティクル・シェイク等の状態管理 + Canvas描画）、`musouVisual.ts`, `jamLightningVisual.ts` |
| AudioManager | `src/game/audio/AudioManager.ts`（Web Audio API、SFXプール + BGMコントローラ）+ `sound.ts`（ゲームイベント→SFXのマッピング facade） |
| UI Canvas / uGUI | React コンポーネント群（`src/components/*.tsx`）。ゲーム世界は `<canvas>` で描画、その**上に**HTML/CSSでHUDを重ねるハイブリッド構成 |

### 状態管理の実体
- **唯一の信頼できる状態**: `GameState`（`src/game/constants.ts` L166–226）。イミュータブルなプレーンオブジェクト。グリッド・プレイヤー・全CPU・トラップ・スキル・フェーズなど**ゲーム進行に関わる全データを1つの木構造に集約**。
- **Reactの再描画トリガー用コピー**: `App.tsx` の `const [game, setGame] = useState<GameState>(...)`。
- **フレームごとの最新値参照用**: `gameRef = useRef(game)`。`useAnimationFrame` のコールバック内はクロージャの陳腐化を避けるため常に `gameRef.current` を読む。
- **視覚専用の補間座標**（ゲームロジックとは別管理、`GameState` には含まれない）: `playerVisualRef`, `rivalVisualRefs`（`Record<number, {x,y}>`）。論理座標にスムーズに追従するアニメーション用の影武者。
- **カメラ**: `cameraRef`（`CameraState`: `cameraX/cameraY/scale/viewWorldW/viewWorldH`）。`computeCameraTransform()`（`src/game/camera.ts`）が毎フレーム、プレイヤー中心・`VIEWPORT_W/H=10`マスズームでの理想位置を計算し、`lerp` で追従。
- **VFX状態**: `vfxRef.current: VfxState`（`src/game/vfx.ts`）。トレイル・シェイク・パーティクル・スキルバーストなど描画専用の一時状態。`GameState` とは独立し、`updateVfx()` で毎フレーム減衰・更新。

### 主要「マネージャー」相当クラス
Unityの `MonoBehaviour` ベースの複数マネージャーとは異なり、**クラスベースの実体は `TutorialManager` のみ**。他は関数モジュール。

- **`TutorialManager`**（`src/game/tutorial/TutorialManager.ts`）: チュートリアルの5ステップ + ステップ5のサブステップ(1-3)進行を管理する唯一のクラス。`update(dtMs, ctx)` を毎フレーム呼び、`{snapshot, callbacks}` を返す状態機械。`useTutorialManager` フックでReact状態にラップされる。
- **`AudioManager`**（`src/game/audio/AudioManager.ts`、シングルトンインスタンス `audioManager` をexport）: Web Audio APIのコンテキスト・BGM (`BgmController`)・SFXプール一元管理。
- 「UIManager」に相当する専任クラスは無い。UI更新は React の再レンダリングと `RaceProgressHud.tsx` 等の個別コンポーネントの props 経由。

### UIの描画更新ロジック — プログレスバー（`RaceProgressHud.tsx`）
これは Canvas 描画ではなく **HTML/CSS（React）オーバーレイ**。

- 位置決め: 各キャラのグリッド座標 → `courseProgressAt()`（`src/game/courseProgress.ts`）で `COURSE_START_X`〜`COURSE_GOAL_X` を 0〜1 に正規化 → CSSの `left: {progress*100}%`。
- **描画順序（z-index）を4層に分離**して重なりの前後関係を固定：
  1. `.game-race-hud-layer--back`（バー背景 + プレイヤーの逆台形タブ）
  2. `.game-race-hud-marker-layer--rivals`（他キャラ、進行度順に `stackOrder` で個別z-index）
  3. `.game-race-hud-marker-layer--player-score`（自キャラの点数テキスト）
  4. `.game-race-hud-marker-layer--player-icon`（自キャラアイコン、常に最前面）
- 同期方法: `App.tsx` が毎フレーム `setGame(res.state)` で `GameState` 全体を更新 → `RaceProgressHud` は props (`game: GameState`) が変わるたびに `buildMarkers()` を再計算して再レンダリング。**メモ化や差分検出は現状なし**（毎フレームの `GameState` 更新に連動してこのコンポーネントも毎回再レンダリングされる。過去に軽量化パッチを試みたが、ユーザー指示によりロールバック済み — 5節「現在の課題」参照）。

### レンダリングパイプライン（Canvas、`src/game/renderer.ts` + `App.tsx`）
1. `render(ctx, gameRef.current, {blink, cull})` — 静的なグリッド全体（床・壁・棚・フロー矢印・棚番号等）をタイル単位で描画。`cull`（`CullBounds`、カメラ可視範囲）で画面外タイルをスキップ。
2. `drawVfx()` — トレイル・シェイク等の背面VFX
3. `drawSmoothEntities()`（`App.tsx`）— 補間座標を使ってプレイヤー・CPU・ピックゲージ・コンボ表示・当たりエフェクトを描画（論理座標のセルは先に `eraseFloorCell` で消してから再描画、ちらつき防止）
4. 覇道威圧オーラ、吸着VFX、トレイルマーク、スキルバーストを追加描画
5. `applyRetroColorFilter(ctx, w, h)` — 全体にレトロ調カラーフィルタを後処理適用

カメラ変換は `ctx.scale(cam.scale)` → `ctx.translate(-cam.cameraX, -cam.cameraY)` で実現。手ブレ的な画面シェイク (`getShakeOffset`) は最外側の `ctx.translate(shake.x, shake.y)` で加算。

### クラス間の依存関係
- **シングルトンは `audioManager` のみ**（モジュールスコープの単一インスタンスexport）。
- 他は**シングルトンではなく、すべて `App.tsx` の1コンポーネント内に閉じたローカル状態 + 純粋関数呼び出し**。グローバルなイベントバス/EventEmitterは存在しない。
- イベント伝播は **`GameEvent[]` の配列を `step()` が返り値として返す**方式（`src/game/events.ts`）。`App.tsx` がこの配列を毎フレーム走査し、`switch`的な `if/else if` チェーンでSFX再生・VFXトリガー・チュートリアル統計更新を行う。**Pub/Subではなく戻り値ベースの疑似イベント駆動**。
- React内では props ドリリングのみ（Context APIも未使用）。状態は全て `App.tsx` に集約され、子コンポーネントは読み取り専用 props + コールバック props で通信。

---

## 6. 現在の課題・未実装・TODO

### コード内の明示的TODO
`TODO` / `FIXME` / `HACK` コメントは**検索した限りゼロ**。代わりに以下のマーカーが実質的な注意点：

- **`@deprecated` が付いた古い関数が複数残存**（削除されず後方互換のためexportされている）:
  - `src/game/skills.ts`: `isSpeedBoostActive`, `getSuperSpeedMoveCooldown`, `getSpeedBoostMoveCooldown`
  - `src/game/levelgen.ts`: `START_CORRIDOR_X`, `SUB_AISLE_XS`, `findPlayerSpawn`, `findCpuSpawnPoints`
  - `src/game/camera.ts`: `computeCameraOffset`
  - → 新規実装時はこれらを使わず、対応する非deprecated関数（`isSuperSpeedActive`, `getPlayerMoveCooldown`, `START_ZONE_X_MIN`, `assignStartSpawns`, `computeCameraTransform`）を使うこと。

- **デバッグ用 `console.log` が本番コードに残存**（`src/game/tutorial/types.ts` L197, L215、`TutorialManager.ts` L195）: チュートリアルのステップ5-1クリア検出時に発火。削除候補。

### ハードコードされていて拡張が必要な箇所
1. **CPU数の上限が定数固定**: `MAX_CPU_COUNT = 7` かつ `RIVAL_PALETTE` も**ちょうど7色**しか定義されていない（`src/game/constants.ts`）。8体以上に拡張する場合はパレット配列も同時に拡張が必須（`rival.id % RIVAL_PALETTE.length` で循環するため動作はするが色が重複する）。
2. **ピック目標数の選択肢が固定配列**: `PICK_COUNT_OPTIONS = [5,10,15,20,25,30]`（`constants.ts`）。UIも `clampPickCount()` もこの配列に依存しており、任意値を許可する設計にはなっていない。
3. **難易度は3種類決め打ち**（`DIFFICULTY_PRESETS: Record<'easy'|'normal'|'hard', ...>`）。動的な難易度カーブやスケーリングの仕組みはない。
4. **スキルは3種類、プレイヤーは常に1つだけ装備**（`selectedSkill: SkillType` は単一値、配列ではない）。複数スキル同時装備や、CPU側のスキル選択ロジック（CPUは常に同じ `rivalSkills` 初期状態を持つが、どのスキルを使うかを選ぶ意思決定コードは**存在しない** — 実質CPUはスキルを使用しない）。
5. **マップは固定生成ロジック1種類のみ**（`generateLibrary()`）。乱数シードは使うが、通路配置・棚配置パターン自体はハードコードされたレイアウトルール（`isMainAisleRow`, `isSubAisleX` 等）で、複数マップテーマの切り替えは未対応。
6. **トラップは banana peel の1種類のみ**。`TrapKind` 型は `'bananaPeel'` のみを許容し、拡張時は型・配置ロジック・当たり判定・描画を追加実装する必要がある。
7. **Supabase 依存が未使用のまま残存**: セーブ/オンラインランキング等を将来実装する場合の土台と思われるが、現状は import 文すら存在しない。

### アーキテクチャ上の既知の懸念
- **`RaceProgressHud` の毎フレーム再レンダリング**: `GameState` 全体が毎フレーム新規オブジェクトとして生成されるため、`RaceProgressHud` は実質的に60fpsで再計算・再レンダリングされる。過去のセッションでスナップショット比較 + `memo` 化による最適化を実装したが、**ユーザーの指示で明示的にロールバック済み**（現在は最適化前の素朴な実装に戻っている）。再度パフォーマンス改善を行う場合は、見た目・描画順を変えずにメモ化する方針が過去に有効だった。
- **`step()` 関数が非常に大きい**（`engine.ts` は2350行超）。衝突解決 (`applyCollision`, `applyRivalRivalCollision`) だけで600行以上を占め、プレイヤー-CPU用とCPU-CPU用で**ほぼ同型のロジックが2重に実装**されている（DRY違反、保守時は両方に手を入れる必要がある）。
- **`Input` 型の `useSkill` はオプショナルな一時フラグ** (`skillUseRef.current` を1フレームだけ立てて `step()` に渡す) であり、複数スキル同時発動や入力バッファリングの余地は考慮されていない。
- **`GameState.rivals` は配列、`rivalSkills` は別配列**で **インデックス（配列位置）で対応**させている（`RivalEntity.id` とは独立）。CPUの並び替えや削除を行う機能を追加する場合、`rivals[i]` と `rivalSkills[i]` の同期を破らないよう要注意（現状は生成時に長さを揃えるだけで、実行中に配列長が変わることは想定されていない）。

---

## 付録: 主要ファイル索引

| ファイル | 役割 |
|---|---|
| `src/App.tsx` | ルートコンポーネント。メインループ (`useAnimationFrame`)、入力集約、Canvas描画呼び出し、全UI合成 |
| `src/game/constants.ts` | `GameState`/`PlayerEntity`/`RivalEntity` 型定義、全定数、カラーパレット |
| `src/game/engine.ts` | コアロジック。`newGame`, `step`, CPU AI, 衝突解決, ノックバック適用 |
| `src/game/skills.ts` | スキル定義・発動・状態管理 |
| `src/game/skillRuntime.ts` | 無双疾走の自動移動処理、覇道威圧のフレーム処理 |
| `src/game/randomKnockback.ts` | ランダム/放射状ノックバックの着地マス計算・無敵判定 |
| `src/game/knockback.ts` | ノックバックの物理的な移動・スタン・視覚FXパラメータ計算 |
| `src/game/traps.ts` | バナナ皮トラップの配置・トリガー・描画 |
| `src/game/levelgen.ts` | マップ生成、BFS、棚位置番号割当、スポーン割当、乱数生成器 |
| `src/game/flow.ts` | レーン順路判定、衝突時の押し戻し/スライド計算 |
| `src/game/camera.ts` | カメラ変換（ズーム・追従・カリング範囲） |
| `src/game/combo.ts` | ピックコンボの計算・速度ボーナス・表示色 |
| `src/game/difficulty.ts` | 難易度別CPUパラメータ |
| `src/game/result.ts` | 順位・コイン計算 |
| `src/game/renderer.ts` | Canvas上のグリッド静的描画 |
| `src/game/vfx.ts` / `musouVisual.ts` / `jamLightningVisual.ts` | パーティクル・エフェクト状態と描画 |
| `src/game/sound.ts` / `audio/AudioManager.ts` | SFX/BGM再生 |
| `src/game/tutorial/*` | チュートリアルステップ進行の状態機械 |
| `src/components/RaceProgressHud.tsx` | 進行度プログレスバーUI（HTML/CSS） |
| `src/components/StartScreen.tsx` | タイトル/設定画面 |
| `src/components/SkillButton.tsx` / `MobileControls.tsx` | スキル発動ボタン・タッチD-pad |
| `src/hooks/useAnimationFrame.ts` | requestAnimationFrame ループのフック化 |
| `src/hooks/useCanvasResize.ts` | Canvasのコンテナサイズ追従・DPR調整 |
| `src/hooks/useTutorialManager.ts` | `TutorialManager` のReactラッパー |
