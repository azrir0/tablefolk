import type { GuidedCoachModel, GuidedCoachStep } from "../guidedTutorials";

export const SKETCH_RELAY_TUTORIAL_META = {
  title: "Sketch Relay",
  botCount: 3,
  botSummary: "1 + 3 Café Bots · Creative Studio Practice",
  quickPitch:
    "Pick a mode preset, write wacky prompts, paint with Flood-Fill & Onion-Skin, and laugh through the Album Showcase!",
} as const;

export interface SketchRelayGuideInput {
  phase: "SETUP" | "ROUND" | "SHOWCASE" | "FINISHED";
  mode: "telephone" | "knockoff" | "sandwich" | "complement" | "animation";
  roundKind:
    | "WRITE"
    | "DRAW"
    | "REDRAW"
    | "GUESS"
    | "DRAW_STARTER"
    | "DRAW_COMPLEMENT"
    | "ANIMATE_FRAME"
    | null;
  roundIndex: number;
  totalRounds: number;
  isHost: boolean;
  hasSubmitted: boolean;
  strokesDrawn: number;
  hasReacted: boolean;
  dynamicTimerTriggered: boolean;
}

export function buildSketchRelayGuide(ctx: SketchRelayGuideInput): GuidedCoachModel {
  const isComplete = ctx.phase === "FINISHED";
  const pastSetup = ctx.phase !== "SETUP";
  const inShowcaseOrDone = ctx.phase === "SHOWCASE" || ctx.phase === "FINISHED";
  const isDrawingRound =
    ctx.roundKind === "DRAW" ||
    ctx.roundKind === "REDRAW" ||
    ctx.roundKind === "DRAW_STARTER" ||
    ctx.roundKind === "DRAW_COMPLEMENT" ||
    ctx.roundKind === "ANIMATE_FRAME";

  const hasWrittenOnce =
    inShowcaseOrDone ||
    ctx.roundIndex > 0 ||
    (ctx.phase === "ROUND" && !isDrawingRound && ctx.hasSubmitted);
  const hasDrawnOnce =
    inShowcaseOrDone ||
    (ctx.phase === "ROUND" && isDrawingRound && (ctx.strokesDrawn > 0 || ctx.hasSubmitted)) ||
    ctx.roundIndex >= 2;
  const hasUsedTools =
    inShowcaseOrDone || ctx.strokesDrawn >= 2 || ctx.roundIndex >= 2;

  const steps: GuidedCoachStep[] = [
    {
      id: "sr-1",
      shortTitle: "Mode Preset",
      done: pastSetup,
      targetId: "sr-prompt",
      title: "Pick a Sketch Mode & Click Start!",
      instruction:
        "Browse all 5 presets right on screen (Classic Telephone, Speed Knock-Off, Sandwich, Finish the Doodle, or Flipbook Studio), check the Estimated Duration, and hit Start Sketching!",
      actionChip: "Choose any preset → Start Sketching!",
      tip: "Dynamic Timer starts the sprint countdown only once the majority clicks DONE!",
    },
    {
      id: "sr-2",
      shortTitle: "Write Prompt",
      done: hasWrittenOnce,
      targetId: "sr-prompt",
      title: "Write a Funny Prompt (or Tap Inspire Me!)",
      instruction:
        "Type a playful phrase for the next artist to illustrate — or tap Inspire Me for an instant café prompt — then click DONE!",
      actionChip: "Type a prompt or tap Inspire Me → DONE!",
      tip: "Short visual scenes (like 'A grumpy cat drinking an iced latte') spark the best twists!",
    },
    {
      id: "sr-3",
      shortTitle: "Sketch Canvas",
      done: hasDrawnOnce,
      targetId: "sr-canvas",
      title: "Draw Inside the Spiral Sketchbook",
      instruction:
        "Paint your assigned prompt right on the warm paper canvas! Your DONE! button unlocks automatically once you draw at least 1 stroke (no accidental blank skips!).",
      actionChip: "Draw on the canvas → Click DONE!",
      tip: "In Flipbook Studio and Finish the Doodle, press H (or tap Onion) to toggle Onion-Skin ghosting!",
    },
    {
      id: "sr-4",
      shortTitle: "Studio Tools",
      done: hasUsedTools,
      targetId: "sr-tools",
      title: "Use Flood-Fill Bucket, Shapes & Undo",
      instruction:
        "Every tool has a clear label and shortcut: Pen (B), Eraser (E), Fill Bucket (G), Line (L), Rect (R), Ellipse (O), Picker (I), plus 20-step Ctrl+Z Undo & 18 studio colors!",
      actionChip: "Try Fill Bucket (G), Shapes, or Colors",
      tip: "Tap Eyedropper (I) to sample any color straight off the canvas — it auto-returns to your brush!",
    },
    {
      id: "sr-5",
      shortTitle: "Album & React",
      done: isComplete || ctx.hasReacted,
      targetId: "sr-album",
      title: "Watch the Album Showcase & Drop Reactions!",
      instruction:
        "Step through every player's sketchbook chain (or play looping Flipbook animations!), tap 😂 🔥 🤯 🎨 reactions, collect Superlative Awards, and export a Comic Strip PNG!",
      actionChip: "Step through Albums & tap emoji reactions",
      tip: "Download any sketchbook as a crisp vertical Comic Strip PNG with 1 click!",
    },
  ];

  const isYourTurn =
    (ctx.phase === "SETUP" && ctx.isHost) ||
    (ctx.phase === "ROUND" && !ctx.hasSubmitted) ||
    ctx.phase === "SHOWCASE";

  let liveStepIndex = 0;
  let liveTitle = steps[0]!.title;
  let liveInstruction = steps[0]!.instruction;
  let liveActionChip = steps[0]!.actionChip;
  let liveTip = steps[0]!.tip;
  let liveTargetId = steps[0]!.targetId;

  if (isComplete) {
    liveStepIndex = 4;
    liveTitle = "Sketch Relay Studio Complete!";
    liveInstruction =
      "Bravo! You've mastered prompts, the full drawing studio, reactions, Superlative Awards, and Comic Strip downloads — ready for a 2–8 player café party!";
    liveActionChip = "Download Strips, Play Again, or Exit";
    liveTip = "Try Flipbook Studio or Finish the Doodle next for awesome Onion-Skin co-op art!";
    liveTargetId = "sr-album";
  } else if (ctx.phase === "SETUP") {
    liveStepIndex = 0;
    liveTitle = ctx.isHost
      ? "Step 1: Choose a Mode Preset & Start!"
      : "Studio Setup: Host Is Choosing a Mode";
    liveInstruction = ctx.isHost
      ? "Every preset shows its 1-line subtitle and Estimated Duration upfront. Try Classic Telephone first (or Flipbook Studio!) and click Start Sketching!"
      : "Review the selected mode, speed, and Dynamic Timer badge while the host starts the studio.";
    liveActionChip = ctx.isHost ? "Click Start Sketching!" : "Wait for host to start";
    liveTip = "Café Practice Bots will write, draw recognizable doodles, and guess right alongside you!";
    liveTargetId = "sr-prompt";
  } else if (ctx.phase === "SHOWCASE") {
    liveStepIndex = 4;
    liveTitle =
      ctx.mode === "animation"
        ? "Flipbook Theater! Watch the Looping Cartoons!"
        : "Album Showcase! Reveal Every Sketchbook Twist!";
    liveInstruction = ctx.isHost
      ? "Tap Next Reveal (or toggle Auto-Advance!) to step through everyone's albums, drop 😂 🔥 🤯 🎨 reactions, and download your favorite Comic Strip PNG!"
      : "Drop live 😂 🔥 🤯 🎨 reactions on your favorite sketches while the host walks through each sketchbook!";
    liveActionChip = ctx.isHost
      ? "Tap Next Reveal & drop emoji reactions!"
      : "Tap 😂 🔥 🤯 🎨 on your favorite panels!";
    liveTip = "Reactions feed directly into Fun Superlative Awards at the finale!";
    liveTargetId = "sr-album";
  } else if (ctx.hasSubmitted) {
    liveStepIndex = isDrawingRound ? 2 : 1;
    liveTitle = "Locked In! Bots Are Finishing Their Pages...";
    liveInstruction =
      "Your page is sealed! Once the Café Bots finish their entries (just a moment!), the next round starts automatically.";
    liveActionChip = "Wait a second for the next round";
    liveTip = "Keep an eye on the top HUD dots to see who has clicked DONE!";
    liveTargetId = "sr-header";
  } else if (ctx.roundKind === "WRITE") {
    liveStepIndex = 1;
    liveTitle = `Round ${ctx.roundIndex + 1}/${ctx.totalRounds}: Write a Prompt!`;
    liveInstruction =
      "Type a funny, vivid idea for another artist to sketch — or tap the Inspire Me button for a curated café prompt — then click DONE!";
    liveActionChip = "Write a prompt (or tap Inspire Me) → DONE!";
    liveTip = "Action + funny character ('A superhero pizza slice') makes hilarious telephone chains!";
    liveTargetId = "sr-prompt";
  } else if (ctx.roundKind === "GUESS") {
    liveStepIndex = 1;
    liveTitle = `Round ${ctx.roundIndex + 1}/${ctx.totalRounds}: Guess This Sketch!`;
    liveInstruction =
      "Look closely at the drawing above and describe what you see in one crisp sentence, then hit DONE!";
    liveActionChip = "Type your guess → Click DONE!";
    liveTip = "Even wild misinterpretations make the Album Showcase ten times funnier!";
    liveTargetId = "sr-prompt";
  } else if (isDrawingRound) {
    liveStepIndex = ctx.strokesDrawn === 0 ? 2 : 3;
    liveTitle =
      ctx.strokesDrawn === 0
        ? `Round ${ctx.roundIndex + 1}/${ctx.totalRounds}: Draw on the Sketchbook!`
        : "Looking Good! Add Color with Fill Bucket or Click DONE!";
    liveInstruction =
      ctx.strokesDrawn === 0
        ? ctx.roundKind === "DRAW_COMPLEMENT"
          ? "Draw right ON TOP of the starter lines to twist them into something surprising! DONE! unlocks after your first new stroke."
          : ctx.roundKind === "ANIMATE_FRAME"
            ? "Draw your animation frame inside the spiral sketchbook! Use the faint Onion-Skin ghost to move the action slightly forward."
            : "Sketch the prompt above right inside the spiral sketchbook! Draw at least 1 stroke to unlock the DONE! button."
        : "Try the Fill Bucket (G), 18 studio colors, Brush Size slider, or Ctrl+Z Undo — then click DONE! when you're happy with it!";
    liveActionChip =
      ctx.strokesDrawn === 0
        ? "Paint on the canvas below"
        : "Use Tools/Colors or click DONE!";
    liveTip = ctx.dynamicTimerTriggered
      ? "Majority finished! Dynamic Timer sprint is ticking — wrap up and tap DONE!"
      : "Keyboard shortcuts: B Pen · E Eraser · G Fill · L Line · R Rect · O Ellipse · Ctrl+Z Undo!";
    liveTargetId = ctx.strokesDrawn === 0 ? "sr-canvas" : "sr-tools";
  }

  return {
    gameSlug: "sketch-relay" as GuidedCoachModel["gameSlug"],
    gameTitle: SKETCH_RELAY_TUTORIAL_META.title,
    botSummary: SKETCH_RELAY_TUTORIAL_META.botSummary,
    isYourTurn,
    isComplete,
    liveStepIndex,
    statusLabel: isComplete
      ? "TUTORIAL COMPLETE"
      : ctx.phase === "SETUP"
        ? "PICK MODE"
        : ctx.phase === "SHOWCASE"
          ? "ALBUM SHOWCASE"
          : ctx.hasSubmitted
            ? "WAITING"
            : isDrawingRound
              ? "YOUR SKETCH"
              : "YOUR PROMPT",
    liveTitle,
    liveInstruction,
    liveActionChip,
    liveTip,
    liveTargetId,
    steps,
  };
}
