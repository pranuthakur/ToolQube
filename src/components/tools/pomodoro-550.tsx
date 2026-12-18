"use client";

import { useEffect, useRef, useState } from "react";
import { numberIn } from "@/lib/mission-550-input";
import { pomodoroPhases, timerAt, type PomodoroPhase, type PomodoroState } from "@/lib/pomodoro-550";
import { Control, initialValues, type Input } from "./mission-550-shared";
import { ToolError } from "./expansion-shared";

const fields: Input[] = [
  { name: "focus", label: "Focus minutes", initial: "25", type: "number", min: 1, max: 180, step: "1" },
  { name: "short", label: "Short break minutes", initial: "5", type: "number", min: 1, max: 60, step: "1" },
  { name: "long", label: "Long break minutes", initial: "15", type: "number", min: 1, max: 120, step: "1" },
  { name: "sessions", label: "Focus sessions", initial: "4", type: "number", min: 1, max: 12, step: "1" },
  { name: "sound", label: "Play a sound at phase changes", type: "checkbox" },
];

export function PomodoroTimer() {
  const [values, setValues] = useState(() => initialValues(fields));
  const [phases, setPhases] = useState<PomodoroPhase[]>([]);
  const [timer, setTimer] = useState<PomodoroState | null>(null);
  const [error, setError] = useState("");
  const lastPhase = useRef(0);
  const audio = useRef<AudioContext | null>(null);
  const running = timer?.deadline != null;
  const finished = Boolean(timer && timer.phase >= phases.length);
  useEffect(() => () => { if (audio.current) void audio.current.close().catch(() => {}); }, []);
  useEffect(() => {
    if (!running) return;
    function update() { setTimer((current) => current ? timerAt(current, phases, Date.now()) : null); }
    const interval = window.setInterval(update, 200);
    document.addEventListener("visibilitychange", update);
    return () => { window.clearInterval(interval); document.removeEventListener("visibilitychange", update); };
  }, [running, phases]);

  useEffect(() => {
    if (!timer || lastPhase.current === timer.phase) return;
    lastPhase.current = timer.phase;
    const context = audio.current;
    if (values.sound !== "true" || !context || context.state !== "running") return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;
    oscillator.frequency.value = 660;
    gain.gain.setValueAtTime(.08, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + .25);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + .25);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }, [timer, values.sound]);

  function start() {
    setError("");
    try {
      if (timer && !finished) {
        setTimer({ ...timer, deadline: Date.now() + timer.remaining });
        return;
      }
      const plan = pomodoroPhases(numberIn(values.focus, 1, 180, "Focus minutes", true),
        numberIn(values.short, 1, 60, "Short break", true), numberIn(values.long, 1, 120, "Long break", true),
        numberIn(values.sessions, 1, 12, "Focus sessions", true));
      if (values.sound === "true") {
        audio.current ??= new AudioContext();
        void audio.current.resume().catch(() => setError("The timer is running. Sound is unavailable."));
      }
      lastPhase.current = 0;
      setPhases(plan);
      setTimer({ phase: 0, deadline: Date.now() + plan[0].duration, remaining: plan[0].duration });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not start the timer.");
    }
  }

  const seconds = Math.ceil((timer?.remaining ?? (Number(values.focus) || 0) * 60000) / 1000);
  const phase = timer && phases[timer.phase];
  return <div className="card grid min-w-0 gap-4 p-4 sm:p-6">
    <fieldset disabled={Boolean(timer && !finished)} className="grid min-w-0 gap-3 sm:grid-cols-2">
      {fields.map((field) => <Control key={field.name} field={field} value={values[field.name]} change={(value) => {
        setValues((old) => ({ ...old, [field.name]: value })); setError(""); setTimer(null);
      }} />)}
    </fieldset>
    <div className="rounded-xl bg-[var(--elevated)] p-5 text-center">
      <p role="status" className="text-sm font-semibold">{finished ? "Cycle complete" : phase ? phase.label + " · Session " + phase.session + " of " + values.sessions : "Ready to focus"}</p>
      <p role="timer" aria-label="Time remaining" className="text-4xl font-bold tabular-nums">{String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}</p>
      {phase && <progress className="mt-2 w-full" max={phase.duration} value={Math.min(phase.duration, timer.remaining)} aria-label="Current phase progress" />}
    </div>
    <div className="flex flex-wrap gap-2">
      {running ? <button className="btn btn-primary px-5 py-2.5" type="button" onClick={() => setTimer((current) => current ? { ...timerAt(current, phases, Date.now()), deadline: null } : null)}>Pause</button>
        : <button className="btn btn-primary px-5 py-2.5" type="button" onClick={start}>{timer && !finished ? "Resume" : "Start"}</button>}
      <button className="btn btn-soft px-4 py-2" type="button" onClick={() => { setTimer(null); setPhases([]); setError(""); lastPhase.current = 0; }}>Reset</button>
    </div>
    <ToolError message={error} />
  </div>;
}
