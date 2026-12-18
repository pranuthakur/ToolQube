export type PomodoroPhase = { label: string; duration: number; session: number };
export type PomodoroState = { phase: number; remaining: number; deadline: number | null };

export function timerAt(state: PomodoroState, phases: PomodoroPhase[], now: number): PomodoroState {
  if (state.deadline === null) return state;
  let { phase, deadline } = state;
  while (phase < phases.length && now >= deadline) {
    phase++;
    if (!phases[phase]) return { phase, remaining: 0, deadline: null };
    deadline += phases[phase].duration;
  }
  return { phase, remaining: Math.max(0, deadline - now), deadline };
}

export function pomodoroPhases(focus: number, short: number, long: number, sessions: number): PomodoroPhase[] {
  return Array.from({ length: sessions }, (_, index) => [
    { label: "Focus", duration: focus * 60_000, session: index + 1 },
    { label: index === sessions - 1 ? "Long break" : "Short break", duration: (index === sessions - 1 ? long : short) * 60_000, session: index + 1 },
  ]).flat();
}
