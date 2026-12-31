import { buildNightTrialRoleDeck, NIGHT_TRIAL_ROLES, type NightTrialMode } from "@tablefolk/game-night-trial";
import { BookOpen, Check, Gavel, Hand, MessageCircle, Moon, Shield } from "lucide-react";
import { RoleSeal, SquareSky } from "./NightTrialArt";

export function TrialSetup({
  count,
  mode,
  onChange,
}: {
  count: number;
  mode: NightTrialMode;
  onChange: (mode: NightTrialMode) => void;
}) {
  const { roles } = buildNightTrialRoleDeck(count, mode, 1);
  const total = (side: "town" | "syndicate") =>
    roles.filter((r) => NIGHT_TRIAL_ROLES[r].faction === side).length;
  return (
    <div className="nt-setup" role="group" aria-label="Night Trial mode">
      <button type="button" aria-pressed={mode === "classic"} onClick={() => onChange("classic")}>
        <RoleSeal role="inspector" />
        <span>
          Classic Trial<small>5–16 players</small>
        </span>
      </button>
      <button
        type="button"
        disabled={count < 6}
        aria-pressed={mode === "chaos"}
        onClick={() => onChange("chaos")}
      >
        <RoleSeal role="lone_wolf" />
        <span>
          Chaos Square<small>{count < 6 ? "Needs 6 players" : "Adds Lone Wolf"}</small>
        </span>
      </button>
      <p aria-live="polite">
        {count < 5 ? "At 5 players · " : ""}
        {total("town")} Town · {total("syndicate")} Syndicate
        {roles.includes("trickster") && " · 1 Trickster"}
        {roles.includes("lone_wolf") && " · 1 Lone Wolf"}
      </p>
    </div>
  );
}

export function TrialLesson({ step, progress = 1 }: { step: number; progress?: number }) {
  const acted = progress >= 0.4;
  const night = step <= 2;
  return (
    <div className="nt-lesson" data-sky={night ? "night" : "day"}>
      <div className="nt-scene">
        <SquareSky night={night} />
        <strong>{["", "Secret roles", "Night 1", "Morning Gazette", "The verdict"][step]}</strong>
      </div>
      <div className="nt-example">
        {step === 1 && (
          <>
            <span>
              <RoleSeal role="inspector" />
              {acted ? "Inspector" : "Town"}
            </span>
            <span>
              <RoleSeal role="framer" />
              {acted ? "Framer" : "Syndicate"}
            </span>
            <span>
              <RoleSeal role="trickster" />
              {acted ? "Trickster" : "Neutral"}
            </span>
          </>
        )}
        {step === 2 && (
          <>
            <RoleSeal role="inspector" />
            <div>
              <strong>Inspector</strong>
              <p>
                {acted ? (
                  <>
                    <Check /> Inspect Mae tonight
                  </>
                ) : (
                  <>
                    <Moon /> Pick a player to inspect
                  </>
                )}
              </p>
            </div>
          </>
        )}
        {step === 3 && (
          <>
            <RoleSeal role="inspector" />
            <div>
              <strong>{acted ? "My Casebook" : "Private night log"}</strong>
              <p>
                {acted ? (
                  <>
                    <BookOpen /> Night 1 · Mae seems innocent.
                  </>
                ) : (
                  <>
                    <MessageCircle /> Mae seems innocent.
                  </>
                )}
              </p>
            </div>
          </>
        )}
        {step === 4 && (
          <>
            <span>
              <Gavel />
              Guilty
            </span>
            <span data-picked={acted}>{acted ? <Check /> : <Shield />}Innocent</span>
            <span>
              <Hand />
              Abstain
            </span>
          </>
        )}
      </div>
    </div>
  );
}
