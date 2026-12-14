import { useCallback, useEffect, useRef, useState } from 'react';
import { GameState, GameMode, DEFAULT_CPU_COUNT, DEFAULT_PICK_COUNT, PLAYER_COOLDOWN_MS, TILE, FEVER_DURATION_MS } from './game/constants';
import { getComboCanvasColor, getComboMoveCooldown } from './game/combo';
import { computeCameraTransform, cullBoundsFromCamera, gridDecorOffset, type CameraState, type CullBounds } from './game/camera';
import { Difficulty } from './game/difficulty';
import { Direction, Input, isPickInput, newGame, startPlaying, enterTutorial, returnToStart, step, getKnockbackVisualOffset, isKnockbackMoving, getKnockbackDrawFx } from './game/engine';
import {
  render,
  drawCharacterAt,
  drawPickGaugeAt,
  drawCollisionFxAt,
  drawPlayerMarkerAt,
  eraseFloorCell,
  applyRetroColorFilter,
  drawOffscreenTargetIndicator,
  drawHomeReturnSpeechBubble,
  drawPopSpeechBubble,
  isNavTargetOffscreen,
} from './game/renderer';
import { sfx, setMuted, isMuted, unlockAudio, playSkillSfx, startBgm, fadeOutBgm, stopBgm, suspendAudioForBackground, resumeAudioFromBackground } from './game/sound';
import { AudioSettingsModal } from './components/AudioSettingsModal';
import { useKeyboardInput } from './hooks/useKeyboardInput';
import { useAnimationFrame } from './hooks/useAnimationFrame';
import { useCanvasResize } from './hooks/useCanvasResize';
import { StartScreen } from './components/StartScreen';
import { TutorialScene } from './components/TutorialScene';
import { GameplayTopBar } from './components/GameplayTopBar';
import { RaceProgressHud } from './components/RaceProgressHud';
import { ComboHud } from './components/ComboHud';
import { CountdownOverlay } from './components/CountdownOverlay';
import { PaAnnounceOverlay } from './components/PaAnnounceOverlay';
import {
  COUNTDOWN_GO_HOLD_MS,
  COUNTDOWN_STEP_MS,
  COUNTDOWN_STEPS,
  type CountdownLabel,
  isGoLabel,
} from './game/countdown';
import {
  PA_DISPLAY_MS,
  PA_GO_DELAY_MS,
  PA_GO_TEXT,
  PA_FEVER_TEXT,
  PA_TIME_WARNING_MS,
  PA_TIME_WARNING_TEXT,
} from './game/paAnnounce';
import { loadBreakRoomBackground } from './game/breakRoomBackground';
import { loadBananaPeelImage } from './game/bananaPeelSprite';
import { loadTopHeaderBackground } from './game/topHeaderBackground';
import { SkillButton } from './components/SkillButton';
import { MobileControls } from './components/MobileControls';
import { ResultOverlay } from './components/ResultOverlay';
import { PortraitOrientationLock } from './components/PortraitOrientationLock';
import { useTutorialManager } from './hooks/useTutorialManager';
import { applyTutorialEvents, createTutorialStats, resetStep5Stats } from './game/tutorial/types';
import { applyTutorialStepLayout } from './game/tutorial/layout';
import {
  getPlayerMoveCooldown,
  isSkillReady,
  isMusouActive,
  isMusouRunning,
  isPushThroughActive,
  SKILL_TYPES,
  SkillType,
} from './game/skills';
import type { TutorialCallback, TutorialPhase } from './game/tutorial/types';
import { debugForceNearestRivalSkill } from './game/debug';
import { lerp } from './game/anim';
import { drawMusouAfterimages, drawMusouDashAura } from './game/musouVisual';
import {
  createVfx,
  drawVfx,
  drawPickAbsorbVfx,
  drawTrailMarks,
  drawSkillBurst,
  getHarvestCharacterFx,
  getLandingSquash,
  getShakeOffset,
  resetVfx,
  triggerCollisionShake,
  triggerHitStop,
  triggerKnockbackFx,
  triggerKnockbackLandingFx,
  triggerKnockbackWallFx,
  triggerComboPop,
  triggerGoalUnlock,
  triggerPickComplete,
  triggerSkillActivate,
  triggerRivalSkillActivate,
  triggerTrailMark,
  triggerWinBurst,
  triggerCountdownPulse,
  triggerRaceGoBurst,
  triggerMusouArrival,
  triggerMusouHitShockwave,
  clearMusouTrail,
  tickMusouVisuals,
  triggerJamLightning,
  triggerLapComplete,
  triggerFeverStart,
  drawFeverScreenOverlay,
  triggerSkillClashFx,
  drawHadouAura,
  drawRivalSkillBurst,
  countdownBurstOrigin,
  updateVfx,
  type VfxState,
} from './game/vfx';

// HTML/CSS HUD（RaceProgressHud/ComboHud/SkillButton等）への状態反映間隔。
// Canvas描画はgameRef/vfxRefを直接参照して毎フレーム描画されるため、この値を上げても
// ゲーム自体の見た目・操作感には影響しない（HUDの数値更新頻度のみが下がる）。
const HUD_SYNC_INTERVAL_MS = 50; // 20Hz

function snapCameraTo(
  cameraRef: React.MutableRefObject<CameraState>,
  viewportRef: React.MutableRefObject<{ width: number; height: number }>,
  gridX: number,
  gridY: number,
) {
  const { width, height } = viewportRef.current;
  cameraRef.current = computeCameraTransform(gridX, gridY, width, height);
}

function syncRivalVisuals(
  refs: React.MutableRefObject<Record<number, { x: number; y: number }>>,
  game: GameState,
) {
  for (const rival of game.rivals) {
    if (!refs.current[rival.id]) {
      refs.current[rival.id] = { x: rival.x, y: rival.y };
    }
  }
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const viewportRef = useCanvasResize(canvasRef, canvasWrapRef);
  const kbRef = useKeyboardInput();

  const [game, setGame] = useState<GameState>(() => {
    const g = newGame(undefined, 'normal', SkillType.SuperSpeed, DEFAULT_CPU_COUNT, DEFAULT_PICK_COUNT);
    return g;
  });
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [cpuCount, setCpuCount] = useState(DEFAULT_CPU_COUNT);
  const [pickCount, setPickCount] = useState(DEFAULT_PICK_COUNT);
  const [mode, setMode] = useState<GameMode>('raceToGoal');
  const gameRef = useRef(game);
  gameRef.current = game;

  const [muted, setMutedState] = useState(() => isMuted());
  const mutedRef = useRef(false);
  mutedRef.current = muted;
  const [audioSettingsOpen, setAudioSettingsOpen] = useState(false);

  // タブが非表示（バックグラウンド）の間はメインループ（RAF）とオーディオを止め、発熱・バッテリー消費を抑える。
  const [isTabVisible, setIsTabVisible] = useState(
    () => typeof document === 'undefined' || !document.hidden,
  );
  useEffect(() => {
    const onVisibilityChange = () => {
      const visible = !document.hidden;
      setIsTabVisible(visible);
      if (visible) {
        resumeAudioFromBackground();
      } else {
        suspendAudioForBackground();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // Visual interpolated positions (grid units)
  const playerVisualRef = useRef({ x: game.player.x, y: game.player.y });
  const rivalVisualRefs = useRef<Record<number, { x: number; y: number }>>({});

  // Player move cooldown accumulator
  const moveCdRef = useRef(0);
  const blinkRef = useRef(0);
  const cameraRef = useRef<CameraState>({
    cameraX: 0,
    cameraY: 0,
    scale: 1,
    viewWorldW: 648,
    viewWorldH: 504,
  });
  const vfxRef = useRef<VfxState>(createVfx());
  const goalFxDoneRef = useRef(false);
  const skillUseRef = useRef<SkillType | null>(null);
  // 毎フレーム呼ばれるホットパス用に再利用するワークオブジェクト（GCアロケーション削減）。
  const cullBoundsRef = useRef<CullBounds>({ minX: 0, minY: 0, maxX: 0, maxY: 0 });
  const shakeOffsetRef = useRef({ x: 0, y: 0 });
  // HTML/CSS製HUD（進行度バー・コンボ・タイマー等）へのReact状態同期は間引く。
  // Canvas描画自体はgameRef/vfxRefを直接参照するため、この間引きの影響を受けない。
  const hudSyncAccumRef = useRef(0);
  const lastSyncedPhaseRef = useRef(game.phase);

  const [countdownLabel, setCountdownLabel] = useState<CountdownLabel | null>(null);
  const [countdownAnimKey, setCountdownAnimKey] = useState(0);
  const countdownActiveRef = useRef(false);
  const countdownTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [paAnnounce, setPaAnnounce] = useState<string | null>(null);
  const [paAnnounceKey, setPaAnnounceKey] = useState(0);
  const paHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const paTimeWarningFiredRef = useRef(false);

  const clearCountdownTimers = useCallback(() => {
    for (const t of countdownTimersRef.current) clearTimeout(t);
    countdownTimersRef.current = [];
  }, []);

  const clearPaAnnounce = useCallback(() => {
    if (paHideTimerRef.current) {
      clearTimeout(paHideTimerRef.current);
      paHideTimerRef.current = null;
    }
    setPaAnnounce(null);
  }, []);

  const showPaAnnounce = useCallback((text: string) => {
    setPaAnnounce(text);
    setPaAnnounceKey((k) => k + 1);
    if (paHideTimerRef.current) clearTimeout(paHideTimerRef.current);
    paHideTimerRef.current = setTimeout(() => {
      setPaAnnounce(null);
      paHideTimerRef.current = null;
    }, PA_DISPLAY_MS);
  }, []);

  const startRaceCountdown = useCallback(() => {
    clearCountdownTimers();
    countdownActiveRef.current = true;
    setCountdownLabel(null);

    COUNTDOWN_STEPS.forEach((step, i) => {
      const timer = setTimeout(() => {
        setCountdownLabel(step);
        setCountdownAnimKey((k) => k + 1);
        const vfx = vfxRef.current;
        if (isGoLabel(step)) {
          countdownActiveRef.current = false;
          triggerCountdownPulse(vfx, true);
          const cam = cameraRef.current;
          const { width: viewW, height: viewH } = viewportRef.current;
          const origin = countdownBurstOrigin(
            cam.cameraX,
            cam.cameraY,
            cam.scale,
            viewW,
            viewH,
          );
          triggerRaceGoBurst(vfx, origin.x, origin.y);
          sfx.raceGo();
          startBgm();
          const paTimer = setTimeout(() => {
            sfx.paAnnounce();
            showPaAnnounce(PA_GO_TEXT);
          }, PA_GO_DELAY_MS);
          countdownTimersRef.current.push(paTimer);
        } else {
          triggerCountdownPulse(vfx, false);
          sfx.countdownTick();
        }
      }, i * COUNTDOWN_STEP_MS);
      countdownTimersRef.current.push(timer);
    });

    const hideDelay = (COUNTDOWN_STEPS.length - 1) * COUNTDOWN_STEP_MS + COUNTDOWN_GO_HOLD_MS;
    const hideTimer = setTimeout(() => {
      setCountdownLabel(null);
      countdownActiveRef.current = false;
    }, hideDelay);
    countdownTimersRef.current.push(hideTimer);
  }, [clearCountdownTimers, showPaAnnounce]);

  // Current effective input (keyboard OR touch)
  const touchDirRef = useRef<Direction | null>(null);
  const tutorialStatsRef = useRef(createTutorialStats());
  const tutorialPhaseRef = useRef<TutorialPhase>('active');

  const quitTutorial = useCallback(() => {
    const g = returnToStart(gameRef.current);
    gameRef.current = g;
    playerVisualRef.current = { x: g.player.x, y: g.player.y };
    rivalVisualRefs.current = {};
    syncRivalVisuals(rivalVisualRefs, g);
    snapCameraTo(cameraRef, viewportRef, g.player.x, g.player.y);
    moveCdRef.current = 0;
    touchDirRef.current = null;
    tutorialStatsRef.current = createTutorialStats();
    resetVfx(vfxRef.current);
    goalFxDoneRef.current = false;
    setGame(g);
  }, []);

  const { snapshot: tutorialSnapshot, reset: resetTutorialManager, start: startTutorial, tick: tickTutorial } =
    useTutorialManager(quitTutorial);
  tutorialPhaseRef.current = tutorialSnapshot.phase;

  useEffect(() => {
    snapCameraTo(cameraRef, viewportRef, gameRef.current.player.x, gameRef.current.player.y);
  }, []);

  useEffect(() => {
    if (game.phase === 'won' || game.phase === 'lost' || game.phase === 'timeUp') {
      fadeOutBgm();
    }
  }, [game.phase]);

  const applyTutorialLayout = useCallback((callbacks: TutorialCallback[]) => {
    for (const cb of callbacks) {
      if (cb.type === 'subStepStarted') {
        tutorialStatsRef.current = resetStep5Stats(tutorialStatsRef.current, cb.subStep);
        touchDirRef.current = null;
        moveCdRef.current = 0;
        kbRef.current.dir = null;
        const g = applyTutorialStepLayout(gameRef.current, cb.step, cb.subStep);
        gameRef.current = g;
        playerVisualRef.current = { x: g.player.x, y: g.player.y };
        rivalVisualRefs.current = {};
        syncRivalVisuals(rivalVisualRefs, g);
        snapCameraTo(cameraRef, viewportRef, g.player.x, g.player.y);
        setGame(g);
        continue;
      }
      if (cb.type !== 'stepStarted') continue;
      if (cb.step === 5) continue;
      tutorialStatsRef.current = createTutorialStats();
      touchDirRef.current = null;
      moveCdRef.current = 0;
      kbRef.current.dir = null;
      const g = applyTutorialStepLayout(gameRef.current, cb.step);
      gameRef.current = g;
      playerVisualRef.current = { x: g.player.x, y: g.player.y };
      rivalVisualRefs.current = {};
      syncRivalVisuals(rivalVisualRefs, g);
      snapCameraTo(cameraRef, viewportRef, g.player.x, g.player.y);
      setGame(g);
    }
  }, []);

  const resetGame = useCallback(() => {
    clearCountdownTimers();
    countdownActiveRef.current = false;
    setCountdownLabel(null);
    clearPaAnnounce();
    paTimeWarningFiredRef.current = false;
    stopBgm();
    const g = newGame(undefined, difficulty, SkillType.SuperSpeed, cpuCount, pickCount, mode);
    setGame(g);
    gameRef.current = g;
    playerVisualRef.current = { x: g.player.x, y: g.player.y };
    rivalVisualRefs.current = {};
    syncRivalVisuals(rivalVisualRefs, g);
    snapCameraTo(cameraRef, viewportRef, g.player.x, g.player.y);
    moveCdRef.current = 0;
    touchDirRef.current = null;
    resetVfx(vfxRef.current);
    goalFxDoneRef.current = false;
  }, [difficulty, cpuCount, pickCount, mode, clearCountdownTimers, clearPaAnnounce]);

  const beginTutorial = useCallback(() => {
    unlockAudio();
    tutorialStatsRef.current = createTutorialStats();
    const startCallbacks = startTutorial();
    const g = enterTutorial(newGame(undefined, difficulty, SkillType.SuperSpeed, 1, pickCount));
    gameRef.current = g;
    moveCdRef.current = 0;
    resetVfx(vfxRef.current);
    goalFxDoneRef.current = false;
    applyTutorialLayout(startCallbacks);
  }, [difficulty, startTutorial, applyTutorialLayout, pickCount]);

  const handleQuitTutorial = useCallback(() => {
    resetTutorialManager();
    tutorialStatsRef.current = createTutorialStats();
    quitTutorial();
  }, [quitTutorial, resetTutorialManager]);

  const beginGame = useCallback(() => {
    unlockAudio();
    const g = startPlaying(newGame(undefined, difficulty, SkillType.SuperSpeed, cpuCount, pickCount, mode));
    gameRef.current = g;
    playerVisualRef.current = { x: g.player.x, y: g.player.y };
    rivalVisualRefs.current = {};
    syncRivalVisuals(rivalVisualRefs, g);
    snapCameraTo(cameraRef, viewportRef, g.player.x, g.player.y);
    moveCdRef.current = 0;
    vfxRef.current = createVfx();
    goalFxDoneRef.current = false;
    clearPaAnnounce();
    paTimeWarningFiredRef.current = false;
    setGame(g);
    startRaceCountdown();
  }, [difficulty, cpuCount, pickCount, mode, startRaceCountdown, clearPaAnnounce]);

  const toggleMute = useCallback(() => {
    setMutedState((m) => {
      const nm = !m;
      setMuted(nm);
      return nm;
    });
  }, []);

  // --- Main loop ---
  useAnimationFrame((game.phase === 'playing' || game.phase === 'tutorial') && isTabVisible, (dt) => {
    const dtMs = dt * 1000;
    blinkRef.current += dt;
    const g = gameRef.current;
    const vfx = vfxRef.current;
    const isTutorial = g.phase === 'tutorial';
    const tutorialPhase = tutorialPhaseRef.current;
    const tutorialInputActive = !isTutorial || tutorialPhase === 'active';
    const tutorialSimActive =
      !isTutorial || tutorialPhase === 'active' || tutorialPhase === 'clearPending';

    // Smooth visual lerp toward logical positions
    const pv = playerVisualRef.current;
    const playerTarget = getKnockbackVisualOffset(g.player);
    const playerLerp = isKnockbackMoving(g.player.knockback)
      ? 28
      : isMusouActive(g)
        ? 24
        : 16;
    pv.x = lerp(pv.x, playerTarget.x, Math.min(1, playerLerp * dt));
    pv.y = lerp(pv.y, playerTarget.y, Math.min(1, playerLerp * dt));
    const { width: viewW, height: viewH } = viewportRef.current;
    const targetCam = computeCameraTransform(pv.x, pv.y, viewW, viewH);
    const cam = cameraRef.current;
    cam.cameraX = lerp(cam.cameraX, targetCam.cameraX, Math.min(1, 14 * dt));
    cam.cameraY = lerp(cam.cameraY, targetCam.cameraY, Math.min(1, 14 * dt));
    cam.scale = targetCam.scale;
    cam.viewWorldW = targetCam.viewWorldW;
    cam.viewWorldH = targetCam.viewWorldH;
    for (const rival of g.rivals) {
      const rivalTarget = getKnockbackVisualOffset(rival);
      const rv = rivalVisualRefs.current[rival.id] ?? { x: rival.x, y: rival.y };
      const rivalLerp = isKnockbackMoving(rival.knockback) ? 26 : 12;
      rv.x = lerp(rv.x, rivalTarget.x, Math.min(1, rivalLerp * dt));
      rv.y = lerp(rv.y, rivalTarget.y, Math.min(1, rivalLerp * dt));
      rivalVisualRefs.current[rival.id] = rv;
    }

    if (g.phase === 'playing' || (isTutorial && tutorialSimActive)) {
      const countdownFrozen = countdownActiveRef.current;
      // 相打ちクラッシュのヒットストップ中はゲームシミュレーションを完全凍結する（VFXは別途リアルタイム再生）。
      const hitStopActive = vfx.hitStopMs > 0;
      const simFrozen = countdownFrozen || hitStopActive;

      if (tutorialInputActive && !simFrozen) {
        moveCdRef.current += dtMs;
      }

      const kb = kbRef.current;
      const dir =
        tutorialInputActive && !simFrozen ? touchDirRef.current ?? kb.dir : null;
      const pick = tutorialInputActive && !simFrozen ? isPickInput(g, dir) : false;
      const moveCooldown = getComboMoveCooldown(
        getPlayerMoveCooldown(PLAYER_COOLDOWN_MS, g.skills, g),
        g.pickCombo,
      );

      const input: Input = { dir: null, pick, useSkill: skillUseRef.current };
      skillUseRef.current = null;
      if (
        tutorialInputActive &&
        !simFrozen &&
        !pick &&
        moveCdRef.current >= moveCooldown &&
        dir &&
        !g.isPicking &&
        g.player.stun === 0 &&
        !isKnockbackMoving(g.player.knockback)
      ) {
        input.dir = dir;
        moveCdRef.current = 0;
      }

      const res = simFrozen
        ? { state: g, events: [] as const }
        : step(g, input, dtMs);
      for (const ev of res.events) {
        if (ev.type === 'move') {
          triggerTrailMark(vfx, ev.fromX, ev.fromY, ev.dir);
          if (ev.who === 'player') sfx.move();
        } else if (ev.type === 'pickStart' && ev.who === 'player') sfx.start();
        else if (ev.type === 'pickDone' && ev.who === 'player') {
          sfx.pickup();
          const t = res.state.targets[ev.index];
          if (t) triggerPickComplete(vfx, t.x, t.y, 'player');
        } else if (ev.type === 'pickCombo') {
          triggerComboPop(vfx, res.state.player.x, res.state.player.y, ev.combo);
          sfx.combo(ev.combo, ev.tier);
        } else if (ev.type === 'pickDone' && ev.who === 'rival') {
          sfx.pickup();
          const rival =
            res.state.rivals.find((r) => r.id === ev.entityId) ?? res.state.rivals[0];
          const t = rival?.targets[ev.index];
          if (t) triggerPickComplete(vfx, t.x, t.y, 'rival', rival?.id);
        } else if (ev.type === 'collision') {
          sfx.collision({
            playerKnocked: ev.playerKnockedBack,
            rivalKnocked: ev.rivalKnockedBack,
            playerPushed: ev.playerPushed,
            rivalPushed: ev.rivalPushed,
            playerSeed: ev.knockbackSeedA,
            rivalSeed: ev.knockbackSeedB,
          });
          if (ev.involvesPlayer) {
            triggerCollisionShake(vfx, ev.playerWrongWay || ev.rivalWrongWay);
          }
        } else if (ev.type === 'skillClash') {
          // 両者SKILL_ACTIVE同士の相打ちクラッシュ: カメラシェイク＋ヒットストップ＋激突スパーク。
          triggerSkillClashFx(vfx, ev.x, ev.y);
        } else if (ev.type === 'knockback') {
          if (ev.randomLaunch || ev.isAirborne) {
            sfx.knockbackLaunch(ev.seed);
            triggerKnockbackFx(vfx, ev.x, ev.y, ev.dirX, ev.dirY, ev.seed);
            // 波動威圧・無双着地衝撃波の被弾時にも短めのヒットストップを入れる（相打ちクラッシュの100msより短い）。
            triggerHitStop(vfx, 50);
            if (isMusouRunning(res.state)) {
              triggerMusouHitShockwave(vfx, ev.x, ev.y);
            }
          } else {
            sfx.knockbackLight(ev.seed);
          }
        } else if (ev.type === 'airborneLanding') {
          triggerKnockbackLandingFx(vfx, ev.x, ev.y, ev.who, ev.rivalId);
        } else if (ev.type === 'musouComplete') {
          clearMusouTrail(vfx);
          playerVisualRef.current = {
            x: res.state.player.x,
            y: res.state.player.y,
          };
          triggerMusouArrival(vfx, ev.x, ev.y);
        } else if (ev.type === 'jamSignal') {
          triggerJamLightning(vfx, ev.x, ev.y, ev.radius);
        } else if (ev.type === 'trapTriggered') {
          if (ev.kind === 'bananaPeel') sfx.bananaPeel(ev.seed);
          else sfx.bump();
        } else if (ev.type === 'knockbackWallHit') {
          triggerKnockbackWallFx(vfx, ev.x, ev.y);
        } else if (ev.type === 'skillUsed') {
          playSkillSfx(ev.skill);
          if (ev.who === 'rival' && ev.rivalId != null) {
            const rival = res.state.rivals.find((r) => r.id === ev.rivalId);
            if (rival) {
              triggerRivalSkillActivate(
                vfxRef.current,
                ev.rivalId,
                ev.skill,
                rival.x,
                rival.y,
              );
            }
          } else {
            if (ev.skill === SkillType.SuperSpeed) {
              clearMusouTrail(vfx);
              playerVisualRef.current = {
                x: res.state.player.x,
                y: res.state.player.y,
              };
            }
            triggerSkillActivate(
              vfxRef.current,
              ev.skill,
              res.state.player.x,
              res.state.player.y,
            );
          }
        } else if (ev.type === 'win') {
          sfx.win();
          triggerWinBurst(vfx, res.state.player.x, res.state.player.y);
        } else if (ev.type === 'lose') sfx.bump();
        else if (ev.type === 'lapComplete') {
          sfx.lapComplete();
          triggerLapComplete(vfx, res.state.player.x, res.state.player.y, ev.lap);
        } else if (ev.type === 'feverStart') {
          sfx.paAnnounce();
          showPaAnnounce(PA_FEVER_TEXT);
          triggerFeverStart(vfx, res.state.player.x, res.state.player.y);
        }
      }
      if (
        res.state.mode === 'lapAttack' &&
        res.state.phase === 'playing' &&
        !paTimeWarningFiredRef.current &&
        res.state.raceTimeRemainingMs <= PA_TIME_WARNING_MS
      ) {
        paTimeWarningFiredRef.current = true;
        sfx.paAnnounce();
        showPaAnnounce(PA_TIME_WARNING_TEXT);
      }
      if (
        res.state.currentTarget >= res.state.pickCount &&
        !goalFxDoneRef.current &&
        res.state.phase === 'playing'
      ) {
        triggerGoalUnlock(vfx, res.state.goals);
        goalFxDoneRef.current = true;
      }
      if (res.state !== g) {
        gameRef.current = res.state;
        // HUD（HTML/CSS）への反映は20Hzに間引く。ゲーム進行やCanvas描画はgameRefを直接参照するため無影響。
        // フェーズ遷移（won/lost等）だけは表示の遅延を避けるため即時反映する。
        hudSyncAccumRef.current += dtMs;
        const phaseChanged = res.state.phase !== lastSyncedPhaseRef.current;
        if (phaseChanged || hudSyncAccumRef.current >= HUD_SYNC_INTERVAL_MS) {
          hudSyncAccumRef.current = 0;
          lastSyncedPhaseRef.current = res.state.phase;
          setGame(res.state);
        }
        if (res.events.some((e) => e.type === 'collision' || e.type === 'yield' || e.type === 'knockback' || e.type === 'trapTriggered')) {
          playerVisualRef.current = {
            x: res.state.player.x,
            y: res.state.player.y,
          };
          for (const rival of res.state.rivals) {
            rivalVisualRefs.current[rival.id] = { x: rival.x, y: rival.y };
          }
        }
      }

      if (isTutorial) {
        tutorialStatsRef.current = applyTutorialEvents(
          tutorialStatsRef.current,
          gameRef.current,
          res.events,
        );
        const callbacks = tickTutorial(dtMs, {
          game: gameRef.current,
          recentEvents: res.events,
          stats: tutorialStatsRef.current,
        });
        applyTutorialLayout(callbacks);
        for (const cb of callbacks) {
          if (cb.type === 'stepCleared' || cb.type === 'subStepCleared') sfx.pickup();
          if (cb.type === 'tutorialComplete') sfx.win();
        }
      }
    } else if (isTutorial) {
      const callbacks = tickTutorial(dtMs, {
        game: gameRef.current,
        recentEvents: [],
        stats: tutorialStatsRef.current,
      });
      applyTutorialLayout(callbacks);
      for (const cb of callbacks) {
        if (cb.type === 'tutorialComplete') sfx.win();
      }
    }

    updateVfx(
      vfx,
      dtMs,
      g.phase === 'playing' || (isTutorial && (tutorialInputActive || tutorialPhase === 'clearPending')),
      {
        player: playerVisualRef.current,
        rivals: rivalVisualRefs.current,
      },
    );

    const pHarvestForTrail = getHarvestCharacterFx(vfx, 'player');
    tickMusouVisuals(
      vfx,
      dtMs,
      isMusouRunning(g),
      isMusouRunning(g)
        ? {
            gx: g.player.x,
            gy: g.player.y + pHarvestForTrail.yOffsetPx / TILE,
          }
        : null,
    );

    // Render
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const { width: viewW, height: viewH, dpr } = viewportRef.current;
        const shake = getShakeOffset(vfxRef.current, shakeOffsetRef.current);
        const cam = cameraRef.current;
        const cull = cullBoundsFromCamera(cam, cullBoundsRef.current);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, viewW, viewH);
        ctx.save();
        ctx.translate(shake.x, shake.y);
        ctx.scale(cam.scale, cam.scale);
        ctx.translate(-cam.cameraX, -cam.cameraY);
        render(ctx, gameRef.current, { blink: blinkRef.current, cull });
        ctx.save();
        const decor = gridDecorOffset();
        ctx.translate(decor.x, decor.y);
        drawVfx(ctx, vfxRef.current, cull);
        if (gameRef.current.phase !== 'start') {
          const hideHomeReturnSpeech =
            gameRef.current.mode === 'lapAttack' &&
            gameRef.current.lapReturning &&
            isNavTargetOffscreen(gameRef.current, cam, viewW, viewH);
          drawSmoothEntities(
            ctx,
            gameRef.current,
            playerVisualRef.current,
            rivalVisualRefs.current,
            blinkRef.current,
            vfxRef.current,
            gridDecorOffset(),
            hideHomeReturnSpeech,
          );
          if (isPushThroughActive(gameRef.current.skills)) {
            drawHadouAura(
              ctx,
              playerVisualRef.current.x,
              playerVisualRef.current.y,
              gameRef.current.player.facing,
              blinkRef.current,
            );
          }
          for (let ri = 0; ri < gameRef.current.rivals.length; ri++) {
            const rivalSkills = gameRef.current.rivalSkills[ri];
            if (!rivalSkills || !isPushThroughActive(rivalSkills)) continue;
            const rival = gameRef.current.rivals[ri];
            const rv = rivalVisualRefs.current[rival.id] ?? { x: rival.x, y: rival.y };
            drawHadouAura(ctx, rv.x, rv.y, rival.facing, blinkRef.current);
          }
          drawPickAbsorbVfx(
            ctx,
            vfxRef.current,
            playerVisualRef.current,
            rivalVisualRefs.current,
            cull,
          );
          drawTrailMarks(ctx, vfxRef.current, cull);
          drawSkillBurst(
            ctx,
            vfxRef.current,
            playerVisualRef.current.x,
            playerVisualRef.current.y,
            blinkRef.current,
          );
          for (const rival of gameRef.current.rivals) {
            const rv = rivalVisualRefs.current[rival.id] ?? { x: rival.x, y: rival.y };
            drawRivalSkillBurst(ctx, vfxRef.current, rival.id, rv.x, rv.y, blinkRef.current);
          }
        }
        ctx.restore();
        ctx.restore();
        drawOffscreenTargetIndicator(ctx, gameRef.current, cam, viewW, viewH, blinkRef.current);
        const feverMs = gameRef.current.feverRemainingMs;
        if (feverMs > 0) {
          drawFeverScreenOverlay(
            ctx,
            viewW,
            viewH,
            blinkRef.current,
            Math.min(1, feverMs / FEVER_DURATION_MS),
          );
        }
        applyRetroColorFilter(ctx, viewW, viewH);
      }
    }
  });

  // Static render on start screen
  useAnimationFrame(game.phase === 'start' && isTabVisible, () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        blinkRef.current += 0.016;
        const { width: viewW, height: viewH, dpr } = viewportRef.current;
        const cam = computeCameraTransform(
          gameRef.current.player.x,
          gameRef.current.player.y,
          viewW,
          viewH,
        );
        const cull = cullBoundsFromCamera(cam);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, viewW, viewH);
        ctx.save();
        ctx.scale(cam.scale, cam.scale);
        ctx.translate(-cam.cameraX, -cam.cameraY);
        render(ctx, gameRef.current, { blink: blinkRef.current, cull });
        ctx.restore();
        applyRetroColorFilter(ctx, viewW, viewH);
      }
    }
  });

  const handleUseSkill = useCallback((skill: SkillType) => {
    const g = gameRef.current;
    if (countdownActiveRef.current) return;
    if (g.phase !== 'playing' && g.phase !== 'tutorial') return;
    if (g.phase === 'tutorial' && g.tutorialSubStep === 0) return;
    if (g.player.stun > 0 || g.player.knockback) return;
    if (!isSkillReady(skill, g.skills)) return;
    unlockAudio();
    skillUseRef.current = skill;
  }, []);

  // DEBUG: [T] キーで一番近いCPUの覇道威圧スキルを強制発動（相打ちクラッシュのテスト用・一時的な機能）
  const handleDebugForceRivalSkill = useCallback(() => {
    const g = gameRef.current;
    if (g.phase !== 'playing' && g.phase !== 'tutorial') return;
    const result = debugForceNearestRivalSkill(g);
    if (!result) return;
    gameRef.current = result.state;
    setGame(result.state);
    playSkillSfx(SkillType.PushThrough);
    triggerRivalSkillActivate(
      vfxRef.current,
      result.rivalId,
      SkillType.PushThrough,
      result.rivalX,
      result.rivalY,
    );
  }, []);

  // Keyboard: Enter/Space starts; Enter/Space/R restarts on won/lost/timeUp; 1/2/3 skills
  // DEVのみ T で最寄りCPU威圧を強制発動。Q/W/EはWASDと衝突するため数字キーを使用。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Digit1' && !e.repeat) {
        e.preventDefault();
        handleUseSkill(SkillType.SuperSpeed);
        return;
      }
      if (e.code === 'Digit2' && !e.repeat) {
        e.preventDefault();
        handleUseSkill(SkillType.PushThrough);
        return;
      }
      if (e.code === 'Digit3' && !e.repeat) {
        e.preventDefault();
        handleUseSkill(SkillType.JamSignal);
        return;
      }
      if (import.meta.env.DEV && e.code === 'KeyT' && !e.repeat) {
        e.preventDefault();
        handleDebugForceRivalSkill();
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') {
        const ph = gameRef.current.phase;
        if (ph === 'start') {
          e.preventDefault();
          beginGame();
        } else if (ph === 'won' || ph === 'lost' || ph === 'timeUp') {
          e.preventDefault();
          resetGame();
        }
      }
      if (e.code === 'KeyR' && !e.repeat) {
        const ph = gameRef.current.phase;
        if (ph === 'won' || ph === 'lost' || ph === 'timeUp') {
          e.preventDefault();
          resetGame();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [beginGame, resetGame, handleUseSkill, handleDebugForceRivalSkill]);

  useEffect(() => {
    loadBreakRoomBackground();
    loadBananaPeelImage();
    loadTopHeaderBackground();
    return () => {
      clearCountdownTimers();
      clearPaAnnounce();
    };
  }, [clearCountdownTimers, clearPaAnnounce]);

  const handleTouchDir = useCallback((d: Direction | null) => {
    touchDirRef.current = d;
  }, []);

  const isGameplay = game.phase === 'playing' || game.phase === 'tutorial';
  const showProgressHud = game.phase === 'playing';
  const showSkillControls =
    game.phase === 'playing' || (game.phase === 'tutorial' && game.tutorialSubStep > 0);
  const showDpad = isGameplay;

  return (
    <div className="game-app text-white">
      <PortraitOrientationLock />

      <div className="pointer-events-none absolute inset-0 z-0 opacity-40">
        <div className="absolute -left-32 -top-32 h-96 w-96 rounded-full bg-[#3bd4ff]/10 blur-3xl" />
        <div className="absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-[#ff8c42]/10 blur-3xl" />
      </div>

      <div className={`game-shell${showProgressHud ? ' game-shell--playing' : ''}`}>
        {showProgressHud && (
          <header className="game-progress-header">
            <div className="game-progress-zone">
              <RaceProgressHud game={game} />
            </div>
          </header>
        )}

        {isGameplay && (
          <GameplayTopBar
            elapsedMs={game.elapsed}
            mode={game.mode}
            raceTimeRemainingMs={game.raceTimeRemainingMs}
            lapCount={game.lapCount}
            feverRemainingMs={game.feverRemainingMs}
            muted={muted}
            onToggleMute={toggleMute}
            onOpenAudioSettings={() => setAudioSettingsOpen(true)}
            onReset={resetGame}
          />
        )}

        <div className="game-canvas-wrap" ref={canvasWrapRef}>
          <canvas
            ref={canvasRef}
            className="game-canvas"
            style={{ imageRendering: 'pixelated' }}
          />
          {game.phase === 'tutorial' && (
            <TutorialScene snapshot={tutorialSnapshot} onQuit={handleQuitTutorial} />
          )}
          {(game.phase === 'won' || game.phase === 'lost' || game.phase === 'timeUp') && (
            <ResultOverlay game={game} onRestart={resetGame} />
          )}
        </div>

        {game.phase === 'playing' && (
          <CountdownOverlay label={countdownLabel} animKey={countdownAnimKey} />
        )}
        {game.phase === 'playing' && (
          <PaAnnounceOverlay text={paAnnounce} animKey={paAnnounceKey} />
        )}
        {(game.phase === 'playing' || game.phase === 'tutorial') && (
          <ComboHud game={game} />
        )}

        {showDpad && (
          <div className="game-controls-dpad game-controls-overlay">
            <MobileControls onDir={handleTouchDir} docked />
          </div>
        )}

        {showSkillControls && (
          <div className="game-controls-skill game-controls-overlay flex flex-col items-end gap-1.5">
            {SKILL_TYPES.map((skill) => (
              <SkillButton
                key={skill}
                skill={skill}
                skills={game.skills}
                game={game}
                onUse={() => handleUseSkill(skill)}
                docked
              />
            ))}
          </div>
        )}

        {game.phase === 'start' && (
          <StartScreen
            difficulty={difficulty}
            cpuCount={cpuCount}
            pickCount={pickCount}
            mode={mode}
            onPickCountChange={setPickCount}
            onDifficultyChange={setDifficulty}
            onCpuCountChange={setCpuCount}
            onModeChange={setMode}
            onStart={beginGame}
            onTutorial={beginTutorial}
            onOpenAudioSettings={() => setAudioSettingsOpen(true)}
          />
        )}

        <AudioSettingsModal
          open={audioSettingsOpen}
          onClose={() => setAudioSettingsOpen(false)}
        />
      </div>
    </div>
  );
}

// Erase grid-rendered entities and redraw at lerped visual positions.
function drawSmoothEntities(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  playerVisual: { x: number; y: number },
  rivalVisuals: Record<number, { x: number; y: number }>,
  blink: number,
  vfx: VfxState,
  decor: { x: number; y: number },
  hideHomeReturnSpeech = false,
) {
  eraseFloorCell(ctx, state, state.player.x, state.player.y, blink);
  eraseFloorCell(ctx, state, Math.round(playerVisual.x), Math.round(playerVisual.y), blink);

  for (const rival of state.rivals) {
    const rivalVisual = rivalVisuals[rival.id] ?? { x: rival.x, y: rival.y };
    eraseFloorCell(ctx, state, rival.x, rival.y, blink);
    eraseFloorCell(ctx, state, Math.round(rivalVisual.x), Math.round(rivalVisual.y), blink);
  }

  const pHarvest = getHarvestCharacterFx(vfx, 'player');
  const py = playerVisual.y + pHarvest.yOffsetPx / TILE;

  const pMoving =
    Math.abs(playerVisual.x - state.player.x) > 0.04 || Math.abs(playerVisual.y - state.player.y) > 0.04;

  if (isMusouRunning(state) && vfx.musouTrail) {
    drawMusouAfterimages(ctx, vfx.musouTrail, { decorX: decor.x, decorY: decor.y });
  }

  // 奥（小さい y）から手前へ描画。ホームで重なったときタイルに埋もれないようにする。
  const rivalsSorted = [...state.rivals].sort((a, b) => {
    const ay = (rivalVisuals[a.id] ?? a).y;
    const by = (rivalVisuals[b.id] ?? b).y;
    return ay - by;
  });

  for (const rival of rivalsSorted) {
    const rivalVisual = rivalVisuals[rival.id] ?? { x: rival.x, y: rival.y };

    const rMoving =
      Math.abs(rivalVisual.x - rival.x) > 0.04 || Math.abs(rivalVisual.y - rival.y) > 0.04;

    const rHarvest = getHarvestCharacterFx(vfx, 'rival', rival.id);
    const ry = rivalVisual.y + rHarvest.yOffsetPx / TILE;
    const rLandingSquash = getLandingSquash(vfx, 'rival', rival.id);

    drawCharacterAt(
      ctx,
      rivalVisual.x,
      ry,
      rival.facing,
      blink,
      rival.stun > 0,
      'rival',
      {
        moving: rMoving,
        squash: rLandingSquash !== 1 ? rLandingSquash : rMoving ? 0.92 : 1,
        jamStun: rival.jamGuideHiddenMs > 0,
        rivalIndex: rival.id,
        knockbackFx: getKnockbackDrawFx(rival.knockback),
      },
    );
    if (rival.isPicking) {
      drawPickGaugeAt(ctx, rivalVisual.x, ry, rival.pickProgress, 'rival', {
        fever: state.feverRemainingMs > 0,
      });
    }
  }

  if (isMusouRunning(state)) {
    drawMusouDashAura(
      ctx,
      playerVisual.x,
      py,
      state.player.facing,
      blink,
      state.player.lastMoveDir,
    );
  }

  const pLandingSquash = getLandingSquash(vfx, 'player');
  drawCharacterAt(ctx, playerVisual.x, py, state.player.facing, blink, state.player.stun > 0, 'player', {
    moving: pMoving,
    squash: pLandingSquash !== 1 ? pLandingSquash : pMoving ? 0.9 : 1,
    speedBoost: isMusouActive(state) || state.pickCombo > 0,
    pushThrough: isPushThroughActive(state.skills),
    musouFade: state.musouFadeMs > 0 ? state.musouFadeMs / 600 : 0,
    jamStun: state.player.jamGuideHiddenMs > 0,
    knockbackFx: getKnockbackDrawFx(state.player.knockback),
  });
  if (state.isPicking) {
    drawPickGaugeAt(ctx, playerVisual.x, py, state.pickProgress, 'player', {
      fever: state.feverRemainingMs > 0,
    });
  }

  if (state.pickCombo > 0) {
    drawComboFloater(ctx, playerVisual.x, py, state.pickCombo, blink);
  }

  drawPlayerMarkerAt(ctx, playerVisual.x, py, blink);

  if (state.mode === 'lapAttack' && state.lapReturning && !hideHomeReturnSpeech) {
    drawHomeReturnSpeechBubble(ctx, playerVisual.x, py, blink);
  }

  const clerk = vfx.homeClerkSpeech;
  if (clerk) {
    const fadeIn = Math.min(1, (clerk.maxTimer - clerk.timer) / 160);
    const fadeOut = Math.min(1, clerk.timer / 280);
    drawPopSpeechBubble(ctx, clerk.x, clerk.y, clerk.label, blink, fadeIn * fadeOut);
  }

  if (state.collisionFx > 0 && state.collisionPos) {
    drawCollisionFxAt(ctx, state.collisionPos.x, state.collisionPos.y, state.collisionFx);
  }
}

function drawComboFloater(
  ctx: CanvasRenderingContext2D,
  fx: number,
  fy: number,
  combo: number,
  blink: number,
) {
  const pulse = 0.82 + 0.18 * Math.sin(blink * Math.PI * 4);
  const cx = fx * TILE + TILE / 2;
  const cy = fy * TILE - 24;
  const color = getComboCanvasColor(combo, performance.now() / 1000);
  ctx.save();
  ctx.globalAlpha = 0.82 * pulse;
  ctx.font = 'bold 9px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText(`${combo} COMBO!`, cx + 1, cy + 1);
  ctx.fillStyle = color;
  ctx.fillText(`${combo} COMBO!`, cx, cy);
  ctx.restore();
}
