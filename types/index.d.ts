export type Summary = {
  /** The turn this summary belongs to; also the id of its placed transcript row. */
  turnId: string
  /** Wall-clock length of the turn in milliseconds. */
  ms: number
  /** Suggested next steps; null while they are still being generated. */
  steps: readonly string[] | null
  /** Each step's explaining sentence, by index, drawn small under its short title; null where there is none. */
  details?: readonly (string | null)[]
  /** Indexes into `steps` the model judged the best next request, together; checked at first, drawn with a star unless Claude's. */
  recommended?: readonly number[]
  /** Indexes into `steps` that Claude itself proposed or recommended in the conversation; drawn with the Claude icon; checked at first only if also recommended (or, for a question, when nothing is). */
  byClaude?: readonly number[]
  /** Indexes into `steps` that are higher-level milestones toward the goal, for Claude to drive on its own; drawn with ◎. */
  milestones?: readonly number[]
  /** True when a surface draws its transcript row; false shows it in the band above the prompt instead. */
  isPlaced: boolean
  /** True when the turn's transcript row stands in the conversation, even where the host has not said that a surface draws it; a surface seen drawing such rows then shows the summary there alone. */
  rowStands?: boolean
  /** What the steps are generated from (clipped), kept so a reload can finish an interrupted generation. */
  request?: string
  /** The labels' language for this turn, as set or detected from the request. */
  lang?: 'en' | 'fi'
  /** The session's goal as found for this turn. */
  goal?: string | null
  /** The question the assistant ended its turn with, if it did; the steps are then replies to it. */
  question?: string | null
  /** What the session is waiting for to finish before the work goes on (a build, a test run, a subagent), when it is. */
  waiting?: string | null
  /** The background work still in flight and the wake-ups scheduled when the turn ended, one line each, as the engine's Stop listed them; absent when it was not heard. */
  inFlight?: readonly string[]
  answer?: string
  /** The part of the conversation the person pointed at from the right-click menu, when the steps are about it. */
  pointed?: string
}

declare module 'claude-code' {
  interface PluginState {
    'next-steps': {
      /** The latest finished turn: its row is the interactive one. */
      last: Summary | null
      selected: readonly number[]
      /** True once the latest row's steps were sent, closed, or a new prompt went in. */
      isHidden: boolean
      /** Whether the text field's words go out with Send; checked by typing, unchecked by hand. */
      isNotePicked: boolean
      /** Duration of every turn that placed a row, by turn id, so older rows keep theirs. */
      durations: Readonly<Record<string, number>>
      /** The session's goal as last found; kept from turn to turn so it stays stable. */
      goal: string | null
      /** The prompt that started the latest turn, kept across reloads. */
      lastRequest: string
    }
  }
}
