import { atom, read, update } from 'claude-code'
import type { ElementTable, EngineInterface, Register } from 'claude-code'

import type { Summary } from '../types'

const last = atom({ plugin: 'next-steps', key: 'last' } as const, null)
const selected = atom({ plugin: 'next-steps', key: 'selected' } as const, [])
const isHidden = atom({ plugin: 'next-steps', key: 'isHidden' } as const, true)
const durations = atom({ plugin: 'next-steps', key: 'durations' } as const, {})
const goal = atom({ plugin: 'next-steps', key: 'goal' } as const, null)
const lastRequest = atom({ plugin: 'next-steps', key: 'lastRequest' } as const, '')
/**
 * The text field's words, kept here and not in state: a state write on every
 * keystroke redrew the band and wrote the text back into the field, losing
 * letters typed meanwhile and moving the cursor. The band redraws only when the
 * field turns empty or not, which picks or unpicks it.
 */
let noteText = ''
/** The text field's place among the picks in `selected`, beside the steps' indexes. */
const NOTE = -1

/** An unpicked checkbox's label: no number until it is picked. */
const UNPICKED = '+'

const MAX_ROWS = 200
const MAX_STEPS = 5

export type Lang = 'en' | 'fi'

/** "45s", "3m 12s", "1h 4m" in English; "45 s", "3 min 12 s", "1 h 4 min" in Finnish. */
export const formatDuration = (ms: number, lang: Lang = 'en'): string => {
  const total = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (lang === 'fi') {
    if (h > 0) return `${h} h ${m} min`
    if (m > 0) return `${m} min ${s} s`
    return `${s} s`
  }
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

const STRINGS = {
  en: {
    done: 'Done',
    took: 'took',
    loading: 'Getting next steps…',
    send: 'Send selected',
    close: 'Close',
    doTheseNext: 'Do these next:',
    byClaude: 'Claude recommends this',
    notePlaceholder: 'Add your own words…',
    fromHere: 'Suggest next steps from here',
    fromHereDetail: 'Next steps about this part of the conversation',
    about: 'About',
  },
  fi: {
    done: 'Valmis',
    took: 'kesto',
    loading: 'Haetaan seuraavia askeleita…',
    send: 'Lähetä valitut',
    close: 'Sulje',
    doTheseNext: 'Tee seuraavaksi nämä:',
    byClaude: 'Clauden suositus',
    notePlaceholder: 'Lisää omin sanoin…',
    fromHere: 'Ehdota seuraavia askeleita tästä',
    fromHereDetail: 'Seuraavat askeleet tästä keskustelun kohdasta',
    about: 'Kohdasta',
  },
} as const

type Strings = (typeof STRINGS)[Lang]

export type LangSetting = Lang | 'auto'

/** The `language` option: "en", "fi", or "auto" (the default, also for anything unknown). */
export const langOf = (options: Readonly<Record<string, unknown>>): LangSetting =>
  options.language === 'en' || options.language === 'fi' ? options.language : 'auto'

const FINNISH_WORDS = new Set([
  'ja', 'on', 'ei', 'se', 'että', 'kun', 'jos', 'eli', 'myös', 'niin', 'nyt', 'vielä', 'kanssa', 'tämä', 'tässä',
  'tee', 'tehdä', 'voitko', 'voisitko', 'pystytkö', 'onko', 'mitä', 'miten', 'miksi', 'missä', 'mikä', 'ole',
  'lisää', 'poista', 'tarkista', 'korjaa', 'muuta', 'kiitos', 'hei', 'joka', 'jotta', 'sitten', 'vain', 'koska',
])

const ENGLISH_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'for', 'with', 'is', 'are', 'it', 'this', 'that', 'these',
  'do', 'does', 'can', 'could', 'would', 'please', 'add', 'fix', 'run', 'check', 'make', 'update', 'remove', 'test',
  'next', 'from', 'so', 'if', 'not', 'what', 'how', 'why', 'when', 'into', 'then', 'also', 'now', 'be',
])

/** A Finnish word by its look: a double vowel or a common case or derivation ending. */
const looksFinnish = (word: string): boolean =>
  /(aa|ii|uu|yy|ää|öö)/.test(word) || /(ssa|ssä|sta|stä|lla|llä|lta|ltä|lle|ksi|nen|ista|istä|ttaa|ttää)$/.test(word)

/**
 * Guesses the language of a text, or undefined when it cannot tell:
 * Finnish on ä/ö, else whichever of common Finnish and English words wins.
 */
export const guessLang = (text: string): Lang | undefined => {
  if (/[äö]/i.test(text)) return 'fi'
  const words = text.toLowerCase().match(/[a-zå]+/g) ?? []
  const fi = words.filter(w => FINNISH_WORDS.has(w) || (!ENGLISH_WORDS.has(w) && looksFinnish(w))).length
  const en = words.filter(w => ENGLISH_WORDS.has(w)).length
  if (fi > en) return 'fi'
  if (en > fi) return 'en'
  return undefined
}

/** The language of a prompt: guessed from its words, else the system locale (LC_ALL / LANG). */
export const detectLang = (text: string, locale?: string): Lang =>
  guessLang(text) ?? (locale !== undefined && locale.toLowerCase().startsWith('fi') ? 'fi' : 'en')

export type ParsedSteps = {
  steps: string[]
  /** A step's explaining sentence, drawn small under its title; null where there is none. */
  details: (string | null)[]
  recommended: number[]
  byClaude: number[]
  milestones: number[]
}

/**
 * Pulls the steps out of a model reply, tolerating code fences and prose around the JSON.
 * Takes `[{ "step": "...", "detail": "...", "recommended": true }, ...]`, or plain strings (none recommended).
 */
export const parseSteps = (text: string): ParsedSteps => {
  const none: ParsedSteps = { steps: [], details: [], recommended: [], byClaude: [], milestones: [] }
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start < 0 || end <= start) return none
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1))
    if (!Array.isArray(parsed)) return none
    const items = parsed
      .map(item => {
        if (typeof item === 'string') return { step: item.trim(), detail: null, recommended: false, byClaude: false, milestone: false }
        if (item !== null && typeof item === 'object' && typeof (item as { step?: unknown }).step === 'string') {
          const o = item as { step: string; detail?: unknown; recommended?: unknown; claude?: unknown; milestone?: unknown }
          return {
            step: o.step.trim(),
            detail: typeof o.detail === 'string' && o.detail.trim().length > 0 ? o.detail.trim() : null,
            recommended: o.recommended === true,
            byClaude: o.claude === true,
            milestone: o.milestone === true,
          }
        }
        return null
      })
      .filter((x): x is { step: string; detail: string | null; recommended: boolean; byClaude: boolean; milestone: boolean } => x !== null && x.step.length > 0)
      .slice(0, MAX_STEPS)
    return {
      steps: items.map(x => x.step),
      details: items.map(x => x.detail),
      recommended: items.flatMap((x, i) => (x.recommended ? [i] : [])),
      byClaude: items.flatMap((x, i) => (x.byClaude ? [i] : [])),
      milestones: items.flatMap((x, i) => (x.milestone ? [i] : [])),
    }
  } catch {
    return none
  }
}

export type Suggestion = ParsedSteps & {
  goal: string | null
  question: string | null
  /** What the session is waiting for to finish before the work goes on, when it is; else null. */
  waiting: string | null
}

/**
 * A question's replies mostly exclude each other: one carries Claude's mark at
 * most, and one starts checked, the model's pick, else Claude's own.
 */
const oneAnswer = (steps: ParsedSteps): ParsedSteps => {
  const byClaude = steps.byClaude.slice(0, 1)
  const recommended = steps.recommended.length > 0 ? steps.recommended.slice(0, 1) : byClaude
  return { ...steps, byClaude, recommended }
}

const textOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.trim().length > 0 ? value.trim() : null

/**
 * Pulls `{ "goal": "...", "question": "..." | null, "waiting": "..." | null, "steps": [...] }`
 * out of a model reply; a bare steps array (no goal, no question, no wait) is taken too.
 */
export const parseSuggestion = (text: string): Suggestion => {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start && (text.indexOf('[') < 0 || start < text.indexOf('['))) {
    try {
      const parsed: unknown = JSON.parse(text.slice(start, end + 1))
      if (parsed !== null && typeof parsed === 'object' && Array.isArray((parsed as { steps?: unknown }).steps)) {
        const o = parsed as { goal?: unknown; question?: unknown; waiting?: unknown; steps: unknown[] }
        const question = textOrNull(o.question)
        const steps = parseSteps(JSON.stringify(o.steps))
        return {
          goal: textOrNull(o.goal),
          question,
          waiting: textOrNull(o.waiting),
          ...(question === null ? steps : oneAnswer(steps)),
        }
      }
    } catch {
      // Fall through to a bare array.
    }
  }
  return { goal: null, question: null, waiting: null, ...parseSteps(text) }
}

/** A piece of background work as the Stop hook lists it (the engine's `background_tasks`). */
export type InFlightTask = {
  type: string
  status: string
  description: string
  command?: string
  agent_type?: string
  server?: string
  tool?: string
  name?: string
}

/** A wake-up the session scheduled for itself (the engine's `session_crons`). */
export type Wakeup = { schedule: string; recurring: boolean; prompt: string }

const MAX_IN_FLIGHT = 8

const oneLine = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`
}

/**
 * What was still under way when a turn ended, one line each for the model to
 * read: the background work in flight, then the wake-ups scheduled.
 */
export const inFlightLines = (tasks: readonly InFlightTask[] = [], wakeups: readonly Wakeup[] = []): string[] =>
  [
    ...tasks.map(task => {
      const what = [task.agent_type, task.name, [task.server, task.tool].filter(x => x !== undefined).join('/')]
        .filter((x): x is string => x !== undefined && x.length > 0)
        .join(' ')
      const command = task.command !== undefined && task.command.length > 0 ? ` [${task.command}]` : ''
      return `${task.type}${what.length > 0 ? ` ${what}` : ''} (${task.status}): ${task.description}${command}`
    }),
    ...wakeups.map(w => `${w.recurring ? 'recurring schedule' : 'scheduled wake-up'} (${w.schedule}): ${w.prompt}`),
  ]
    .slice(0, MAX_IN_FLIGHT)
    .map(line => oneLine(line, 240))

const clip = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max / 2)}\n…\n${text.slice(-max / 2)}`

const goalLine = (previousGoal: string | null) =>
  previousGoal === null
    ? ''
    : `The goal noted so far: "${previousGoal}". Keep it, word for word, unless the conversation has clearly moved on to something else.`

/** When the assistant ended on a question, the steps are its answers. */
const QUESTION = `If the assistant's last turn ended by asking the user something (a question, a choice between options, a request for a go-ahead or approval, whether in its text or in a question put to the user through a tool, such as a question box with answer buttons), set "question" to that question, short (max ~15 words). The steps are then the replies the user could send: first the options the assistant itself offered, in its own words, shortened; then at most two other sensible replies. Each reply's title is short and says what to do (e.g. "Yes, fix it here" or "Option B: a pane"), its detail what that choice means. Otherwise set "question" to null.`

/** Without a question, a step or two hands Claude a larger piece of the goal to drive on its own. */
const MILESTONES = `When the turn ended neither on a question nor with the session waiting, make one or two of the steps higher-level, listed last and marked "milestone": true: a bigger outcome toward the goal that the assistant could drive on its own across several tasks, choosing the smaller steps itself and stopping only for decisions that are the user's (e.g. title "Finish the login flow", detail "Tests, docs and a release, with Claude choosing the smaller steps"). Keep the other steps concrete.`

/** What the engine saw still under way when the turn ended, said to the model; nothing when it was not heard. */
const inFlightNote = (inFlight: readonly string[] | undefined) =>
  inFlight === undefined
    ? ''
    : inFlight.length === 0
      ? ' The engine reports no background work of this session still in flight and no wake-up scheduled.'
      : ` When the turn ended, the engine reported this background work of the session still in flight or scheduled; the session is woken by itself when one finishes or fires:\n${inFlight.map(line => `- ${line}`).join('\n')}\n`

/** A turn can end with the session waiting on work still under way: the band says on what, and the steps fit the wait. */
const waitingRule = (inFlight: readonly string[] | undefined) => `Work out how the turn ended.${inFlightNote(inFlight)}
If the work cannot go on until something finishes (a build, a test run, a deploy, a subagent or workflow still running, a scheduled check, a CI run elsewhere), set "waiting" to one short sentence (max ~14 words) that reads on its own: what is still under way and, where that is so, that the assistant carries on by itself when it finishes (e.g. "The test run is still going; Claude reports back when it is done"). Something left running on purpose, such as a dev server or a file watcher, is not a wait. Otherwise set "waiting" to null.

When the session waits on work it is woken by itself for, as the engine listed above, the assistant is not done: set "steps" to [] and suggest nothing yet; the steps come once it has carried on and finished. When it waits on something it is not woken for (such as a CI run elsewhere), suggest 1 to ${MAX_STEPS} steps that make sense meanwhile: work that neither needs its result nor disturbs it, or checking on it. Never suggest starting what is already running.`

const ASK = `"recommended" puts a star on the steps that together are what the user would most likely send next, as one request. Weigh which combination makes the best next request, not which steps are good in general. Often that is a single step; mark more only when they clearly belong in the same next request, and none when no step stands out (for example when the user has to decide something first). The order of the steps does not matter: never mark a step because it comes first. For a question, mark the one reply you think the user should send.

Set "claude": true on a step only when the assistant itself, in the conversation, recommended that very step: said it recommends or prefers it, or offered to do it next. Merely listing an option is not recommending it. For a question, set it on one reply at most: the one the assistant said it recommends (or its primary answer button), never on several replies. Leave it out for steps only you thought of. "claude" only shows the assistant's mark and checks nothing: if you agree with the assistant's pick, mark it "recommended" too.

Reply with only JSON: {"goal": "...", "question": "..." or null, "waiting": "..." or null, "steps": [{"step": "short title", "detail": "one sentence", "recommended": true, "claude": true, "milestone": true}, ...]} (leave out "claude" and "milestone" where they do not apply)`

/** Asked of a fork of the session's own transcript: it knows the whole conversation. */
const forkPrompt = (previousGoal: string | null, inFlight?: readonly string[]) => `Step outside the conversation for a moment: do not continue the work, call no tools, and do not address the user.

1. In one short sentence (max ~15 words), state the overall goal of this whole session: what the user is ultimately trying to achieve, not just their last message. ${goalLine(previousGoal)}
2. Suggest 3 to ${MAX_STEPS} concrete next steps the user might want the assistant to do next, each one a short title of 2 to 5 words that fits on one line (an imperative, max ~40 characters) and a "detail": one short sentence (max ~20 words) saying what exactly it means or why; each one moving toward that goal (or, when the turn ended on a question, 2 to ${MAX_STEPS} replies to it, and while the session waits, what fits the wait, as below). Do not suggest what is already done.

${QUESTION}

${waitingRule(inFlight)}

${MILESTONES}

Write the goal, the question, what the session waits for and the steps in the language the user writes in.

${ASK}`

/** The part the person pointed at, as the model reads it. */
const pointedPart = (pointed: string) => `The user pointed at this part of the conversation and asked for next steps about it:

<pointed>
${pointed}
</pointed>`

/** Asked of a fork when the person picked "Suggest next steps from here" on a part of the conversation. */
const pointedForkPrompt = (previousGoal: string | null, pointed: string) => `Step outside the conversation for a moment: do not continue the work, call no tools, and do not address the user.

${pointedPart(pointed)}

1. In one short sentence (max ~15 words), state the overall goal of this whole session: what the user is ultimately trying to achieve. ${goalLine(previousGoal)}
2. Suggest 3 to ${MAX_STEPS} concrete next steps about the part the user pointed at, each one a short title of 2 to 5 words that fits on one line (an imperative, max ~40 characters) and a "detail": one short sentence (max ~20 words) saying what exactly it means or why. Read the part in the light of the whole conversation: what it says, what it left open, what it could lead to. Do not suggest what is already done.

Set "question" and "waiting" to null.

Write the goal and the steps in the language the user writes in.

${ASK}`

/** The fallback for a pointed part when there is no transcript to fork. */
const pointedStepsPrompt = (request: string, answer: string, previousGoal: string | null, pointed: string) => `A coding assistant is working on a task with a user.

<request>
${request}
</request>

<final_answer>
${answer}
</final_answer>

${pointedPart(pointed)}

1. In one short sentence (max ~15 words), state the overall goal the user is working toward. ${goalLine(previousGoal)}
2. Suggest 3 to ${MAX_STEPS} concrete next steps about the part the user pointed at, each one a short title of 2 to 5 words (max ~40 characters) and a "detail": one short sentence (max ~20 words) saying what exactly it means or why.

Set "question" and "waiting" to null. Write the goal and the steps in the same language as the request.

${ASK}`

/** The fallback when there is no transcript to fork: the last request and answer alone. */
const stepsPrompt = (request: string, answer: string, previousGoal: string | null, inFlight?: readonly string[]) => `A coding assistant just finished a task.

<request>
${clip(request, 4000)}
</request>

<final_answer>
${clip(answer, 8000)}
</final_answer>

1. In one short sentence (max ~15 words), state the overall goal the user is working toward. ${goalLine(previousGoal)}
2. Suggest 3 to ${MAX_STEPS} concrete next steps the user might want the assistant to do next, each one a short title of 2 to 5 words that fits on one line (an imperative, max ~40 characters) and a "detail": one short sentence (max ~20 words) saying what exactly it means or why; each one moving toward that goal (or, when the turn ended on a question, 2 to ${MAX_STEPS} replies to it, and while the session waits, what fits the wait, as below). Do not suggest things the answer says are already done.

${QUESTION}

${waitingRule(inFlight)}

${MILESTONES}

Write the goal, the question, what the session waits for, the steps and their details in the same language as the request.

${ASK}`

type Elements = Pick<ElementTable, 'Box' | 'Button' | 'Text'> & {
  Svg?: ElementTable<'desktop'>['Svg']
  Input?: ElementTable<'desktop'>['Input']
}

/** Below this many columns the buttons go on a row of their own, above the goal. */
const NARROW_COLUMNS = 80
/** About how many columns the checkbox button and star take before a step's text. */
const STEP_INDENT = 9
/** The row's background under the pointer: a light wash that reads on light and dark themes. */
const HOVER_BACKGROUND = 'rgba(127, 127, 127, 0.16)'

const svgDoc = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`

/** Claude's mark: a spark of rounded rays of uneven length, in Claude's orange. */
const CLAUDE_ICON = svgDoc(
  `<g stroke="#D97757" stroke-width="2.6" stroke-linecap="round">${[10, 7.4, 9.2, 7, 10, 7.8, 9.4, 7.2, 10, 7.6, 9, 8]
    .map((length, k) => {
      const a = (k * Math.PI) / 6 - Math.PI / 2
      const at = (r: number) => `${(12 + r * Math.cos(a)).toFixed(2)}`
      const atY = (r: number) => `${(12 + r * Math.sin(a)).toFixed(2)}`
      return `<line x1="${at(0.6)}" y1="${atY(0.6)}" x2="${at(length)}" y2="${atY(length)}"/>`
    })
    .join('')}</g>`,
)
/** The band's own recommendation: a star. */
const STAR_ICON = svgDoc(
  '<polygon fill="#E8A33D" points="12,2.5 14.8,8.7 21.5,9.3 16.4,13.7 18,20.3 12,16.8 6,20.3 7.6,13.7 2.5,9.3 9.2,8.7"/>',
)
const ICON_SIZE = 14
/** Cells kept for a step's marker, Claude's mark or the star, on every row alike. */

/** Splits text into lines of at most `width` characters at spaces; a longer word gets a line of its own. */
export const wrapWords = (text: string, width: number): string[] => {
  if (!Number.isFinite(width) || text.length <= width) return [text]
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(w => w.length > 0)) {
    if (line.length === 0) line = word
    else if (line.length + 1 + word.length <= width) line = `${line} ${word}`
    else {
      lines.push(line)
      line = word
    }
  }
  if (line.length > 0) lines.push(line)
  return lines.length > 0 ? lines : [text]
}


/** The interactive summary: duration, selectable next steps, send and close. */
const drawSummary = async (
  $: EngineInterface,
  ui: Elements,
  summary: Summary,
  withHotkeys: boolean,
  hasPointer: boolean,
  lang: Lang,
  columns?: number,
) => {
  const t: Strings = STRINGS[lang]
  const { Box, Button, Text, Svg, Input } = ui
  const picked = await read($, selected)
  const steps = summary.steps
  const recommended = summary.recommended ?? []
  const byClaude = summary.byClaude ?? []
  const milestones = summary.milestones ?? []
  const details = summary.details ?? []

  // Picks keep the order they were made in: a pick goes last, an unpick closes the gap.
  const toggle = (i: number) => update($, selected, cur => (cur.includes(i) ? cur.filter(x => x !== i) : [...cur, i]))

  const typed = noteText
  // The field counts as picked only with words in it.
  const counted = picked.filter(i => i !== NOTE || typed.trim().length > 0)
  const isTypedPicked = counted.includes(NOTE)
  const pickedCount = counted.length
  /** A pick's number: its place in the order the picks were made, 1 first. */
  const orderOf = (i: number) => counted.indexOf(i) + 1

  /** `written`: the field's text as Enter sent it, newer than this drawing's. */
  const send = async (written?: string) => {
    // Read the picks and the field now, not as this drawing saw them: typing redraws
    // the band only when the field turns empty or not, so `typed` can be the first letter.
    const order = await read($, selected)
    const own = (written ?? noteText).trim()
    const isOwnPicked = own.length > 0 && (written !== undefined || order.includes(NOTE))
    // Enter in the field sends its words even unpicked: last, if not picked before.
    const sequence = written !== undefined && own.length > 0 && !order.includes(NOTE) ? [...order, NOTE] : order
    const items = sequence.flatMap(i => {
      if (i === NOTE) return isOwnPicked ? [own] : []
      const step = steps?.[i]
      const detail = details[i]
      // The short title with its detail, so Claude reads what was meant.
      return step === undefined ? [] : [detail ? `${step} – ${detail}` : step]
    })
    if (items.length === 0) return
    // Numbered in the order picked, as the band shows them; the person's own words
    // alone go out as typed.
    const numbered = items.map((text, k) => `${k + 1}. ${text}`).join('\n')
    const text =
      items.length === 1 && isOwnPicked ? own : items.length === 1 ? numbered : `${t.doTheseNext}\n${numbered}`
    await update($, isHidden, () => true)
    noteText = ''
    await update($, selected, () => [])
    await $.prompt.submit({ text, asUser: true })
  }

  // While the steps are still being found, the band says so and nothing else:
  // no goal, no buttons, no field to act on yet.
  if (steps === null) return <Text dimColor>{t.loading}</Text>

  const sessionGoal = summary.goal ?? (await read($, goal))
  const stepList = steps ?? []

  // Lay out for the width at hand: beside the goal when there is room for the
  // buttons, else the buttons on a row of their own above it, so the goal gets
  // the full width instead of a narrow column.
  const cols = columns ?? 120
  const isNarrow = cols < NARROW_COLUMNS
  // What is left for a step's text beside its checkbox and star, with a margin
  // for the surface's proportional font.
  const textColumns = columns === undefined ? Infinity : Math.max(20, Math.floor((cols - STEP_INDENT) * 0.92))

  const buttons = (
    <Box flexDirection="row" columnGap={1} flexShrink={0} justifyContent="flex-end">
      {stepList.length > 0 || typed.trim().length > 0 ? (
        <Button
          key="send"
          label={pickedCount > 0 ? `${t.send} (${pickedCount})` : t.send}
          variant="primary"
          onPress={() => send()}
        />
      ) : null}
      <Button key="dismiss" label={t.close} onPress={() => update($, isHidden, () => true)} />
    </Box>
  )
  const questionText =
    summary.question != null && summary.question.length > 0 ? (
      <Text wrap="wrap">
        <Text color="warning" weight="semibold">? </Text>
        {summary.question}
      </Text>
    ) : null
  const waitingText =
    summary.waiting != null && summary.waiting.length > 0 ? (
      <Text key="waiting" wrap="wrap">
        <Text color="warning" weight="semibold">◷ </Text>
        {summary.waiting}
      </Text>
    ) : null
  const pointedText =
    summary.pointed !== undefined && summary.pointed.length > 0 ? (
      <Text key="pointed" dimColor wrap="wrap">
        ↳ {t.about}: “{oneLine(summary.pointed, 120)}”
      </Text>
    ) : null
  const goalText =
    sessionGoal !== null ? (
      <Text weight="semibold" wrap="wrap">
        <Text color="suggestion">◎ </Text>
        {sessionGoal}
      </Text>
    ) : null

  return (
    <Box flexDirection="column">
      {isNarrow ? (
        <Box flexDirection="column" rowGap="xs">
          {buttons}
          {goalText}
        </Box>
      ) : (
        <Box flexDirection="row" justifyContent="space-between" alignItems="flex-start" columnGap={3}>
          <Box flexDirection="column" flexShrink={1}>
            {goalText}
          </Box>
          {buttons}
        </Box>
      )}
      {/* The steps are about a part the person pointed at from the menu: which. */}
      {pointedText !== null ? <Box marginTop="sm">{pointedText}</Box> : null}
      {/* The session waits on work still under way: on what, above what can be sent meanwhile. */}
      {waitingText !== null ? <Box marginTop="sm">{waitingText}</Box> : null}
      {/* Claude ended on a question: the steps below are the replies it offered. */}
      {stepList.length > 0 && questionText !== null ? <Box marginTop="sm">{questionText}</Box> : null}
      {stepList.length === 0 ? null : (
        // The checkbox buttons stand taller than a line of text: the rows always
        // keep room between them, so neighbouring buttons never overlap.
        <Box flexDirection="column" rowGap={hasPointer ? 'xs' : 'sm'} marginTop="sm">
          {stepList.map((step, i) => {
            const isPicked = picked.includes(i)
            const isRecommended = recommended.includes(i)
            const isClaudes = byClaude.includes(i)
            // The whole text toggles the step too. A milestone, a larger piece of the goal for Claude to drive, leads with the goal's mark.
            const title = milestones.includes(i) ? `◎ ${step}` : step
            const detail = details[i] ?? null
            // The title is short, kept to one line on the desktop, where a button's
            // label never wraps; the terminal splits a long one into lines by hand.
            const lines = wrapWords(title, textColumns)
            // Claude's own pick wears its mark, the band's a star, after the title:
            // every title starts right after its checkbox, and no mark leaves no gap.
            const mark =
              isClaudes || isRecommended ? (
                hasPointer && Svg !== undefined ? (
                  <Svg
                    key={`mark-${i}`}
                    source={isClaudes ? CLAUDE_ICON : STAR_ICON}
                    alt={isClaudes ? t.byClaude : '★'}
                    width={ICON_SIZE}
                    height={ICON_SIZE}
                  />
                ) : isClaudes ? (
                  <Text color="claude">✻</Text>
                ) : (
                  <Text color="warning">★</Text>
                )
              ) : null
            return (
              <Box
                key={`row-${i}`}
                flexDirection="row"
                // With a detail under it, the checkbox sits by the title.
                alignItems={detail === null ? 'center' : 'flex-start'}
                // A desktop pads the title inside its button, which already keeps it
                // clear of the checkbox: a gap on top of that pushed it too far off.
                columnGap={hasPointer ? 0 : 1}
                // Padded so the wash under the pointer covers the whole row,
                // the taller checkbox included, not a strip behind the text.
                paddingY={hasPointer ? 'xs' : 0}
                paddingX={hasPointer ? 'xs' : 0}
                hover={hasPointer ? { backgroundColor: HOVER_BACKGROUND } : undefined}
              >
                <Button
                  key={`step-${i}`}
                  // A picked one is filled and numbered in the order picked; the terminal
                  // keeps ✓, its row's number shown as the hotkey.
                  label={withHotkeys ? '✓' : isPicked ? String(orderOf(i)) : UNPICKED}
                  variant={isPicked ? 'primary' : 'secondary'}
                  dimColor={!isPicked}
                  hover={hasPointer && !isPicked ? { dimColor: false } : undefined}
                  hotkey={withHotkeys ? String(i + 1) : undefined}
                  onPress={() => toggle(i)}
                />
                <Box flexDirection="column" flexShrink={1}>
                  {/* The mark sits right after the title, the button's own padding between. */}
                  <Box flexDirection="row" alignItems="center" columnGap={hasPointer ? 0 : 1}>
                    {hasPointer ? (
                      // One line, one button: the pill the desktop draws under the
                      // pointer covers the whole title.
                      <Button
                        key={`text-${i}`}
                        label={title}
                        plain
                        dimColor={!isPicked}
                        hover={!isPicked ? { dimColor: false } : undefined}
                        onPress={() => toggle(i)}
                      />
                    ) : (
                      <Box flexDirection="column" flexShrink={1}>
                        {lines.map((line, n) => (
                          <Button
                            key={`text-${i}-${n}`}
                            label={line}
                            plain
                            dimColor={!isPicked}
                            onPress={() => toggle(i)}
                          />
                        ))}
                      </Box>
                    )}
                    {mark}
                  </Box>
                  {/* What the step means, in smaller text under it; it wraps freely.
                      A desktop pads the text inside the title's button, about a
                      cell: the detail is inset as much, so both start in one column,
                      about a cell from the checkbox. */}
                  {detail !== null ? (
                    <Box key={`detail-${i}`} paddingLeft={hasPointer ? 1 : 0}>
                      <Text size="caption" dimColor wrap="wrap">
                        {detail}
                      </Text>
                    </Box>
                  ) : null}
                </Box>
              </Box>
            )
          })}
        </Box>
      )}
      {/* The person's own words: a row like a step's, its checkbox checked by
          typing; they go out after the picked steps with Send, or on Enter. */}
      {/* Waiting on Claude's own work with nothing to suggest yet: no field either. */}
      {Input !== undefined && !(stepList.length === 0 && waitingText !== null) ? (
        <Box
          key="note-row"
          flexDirection="row"
          alignItems="center"
          columnGap={1}
          width="100%"
          marginTop={stepList.length > 0 ? 'xs' : 'sm'}
          paddingX={hasPointer ? 'xs' : 0}
        >
          <Button
            key="note-pick"
            label={withHotkeys ? '✓' : isTypedPicked ? String(orderOf(NOTE)) : UNPICKED}
            variant={isTypedPicked ? 'primary' : 'secondary'}
            dimColor={!isTypedPicked}
            onPress={() => toggle(NOTE)}
          />
          {/* The field takes the rest of the row. */}
          <Box flexGrow={1} flexShrink={1} flexDirection="column" alignItems="stretch">
            <Input
              // A field of its own per turn, so each starts empty; no `value`, so a
              // redraw never writes over what is being typed.
              key={`note-${summary.turnId}`}
              placeholder={t.notePlaceholder}
              // Send at the top sends; Enter does too, as the small ↵ beside the
              // focused field says (an empty label drew a blank pill there).
              submitLabel="↵"
              onInput={value => {
                const wasEmpty = noteText.trim().length === 0
                noteText = value
                const isEmpty = value.trim().length === 0
                // Typing into an empty field checks it; emptying it unchecks it.
                if (wasEmpty !== isEmpty) {
                  void update($, selected, cur => (isEmpty ? cur.filter(x => x !== NOTE) : cur.includes(NOTE) ? cur : [...cur, NOTE]))
                }
              }}
              onSubmit={value => void send(value)}
            />
          </Box>
        </Box>
      ) : null}
    </Box>
  )
}

const STEPS_TIMEOUT_MS = 90_000

/** How many conversation rows' texts the menu keeps, newest last, to know what a right-click was on. */
const MAX_ROW_TEXTS = 300
/** The most of a pointed part the model is given. */
const MAX_POINTED = 4000

/** The `$.store` key that keeps the surfaces seen drawing this mod's transcript rows. */
const DRAWS_ROWS_KEY = 'surfacesDrawingRows'

/** The prompts the engine itself starts a turn with after a wait: not the person's words. */
const WAKE_UPS: ReadonlySet<string | undefined> = new Set(['task-notification', 'scheduled-trigger'])

const NONE: Suggestion = { goal: null, question: null, waiting: null, steps: [], details: [], recommended: [], byClaude: [], milestones: [] }

/**
 * Finds the session's goal and goal-aligned steps for one turn and stores them:
 * first from a fork of the whole conversation, else from the last request and
 * answer. Both are told what was still in flight when the turn ended, where the
 * engine said. Never leaves the summary stuck loading.
 */
const generateSteps = async (
  $: EngineInterface,
  turnId: string,
  request: string,
  answer: string,
  isAutoLang: boolean,
  inFlight?: readonly string[],
  pointed?: string,
) => {
  const previousGoal = await read($, goal).catch(() => null)
  let parsed: Suggestion = NONE
  // The engine listed work the session is woken for: Claude carries on by itself.
  const isWokenBySelf = pointed === undefined && inFlight !== undefined && inFlight.length > 0

  try {
    const timedOut = $.clock.sleep(STEPS_TIMEOUT_MS).then(() => null)
    const forked = await Promise.race([$.model.fork({
      prompt: pointed !== undefined ? pointedForkPrompt(previousGoal, pointed) : forkPrompt(previousGoal, inFlight),
    }), timedOut])
    if (forked !== null && forked.isAnswered) parsed = parseSuggestion(forked.text)
  } catch {
    // No fork: fall back below.
  }

  // Waiting with nothing to suggest yet is an answer too: no fallback call for it.
  if (parsed.steps.length === 0 && parsed.waiting === null) {
    try {
      const reply = await $.model.complete({
        model: 'opus',
        prompt:
          pointed !== undefined
            ? pointedStepsPrompt(request, answer, previousGoal, pointed)
            : stepsPrompt(request, answer, previousGoal, inFlight),
        effort: 'low',
        maxTokens: 1024,
        timeoutMs: STEPS_TIMEOUT_MS,
      })
      if (reply.isAnswered) parsed = parseSuggestion(reply.text)
    } catch {
      // A refused call shows the duration alone.
    }
  }

  // While Claude carries on by itself there is nothing to send yet: the band shows the wait alone.
  if (isWokenBySelf && parsed.waiting !== null) {
    parsed = { ...parsed, steps: [], details: [], recommended: [], byClaude: [], milestones: [], question: null }
  }

  const current = await read($, last)
  if (current === null || current.turnId !== turnId) return
  if (parsed.goal !== null) await update($, goal, () => parsed.goal)
  await update($, last, cur =>
    cur !== null && cur.turnId === turnId
      ? {
          ...cur,
          steps: parsed.steps,
          details: parsed.details,
          recommended: parsed.recommended,
          byClaude: parsed.byClaude,
          milestones: parsed.milestones,
          goal: parsed.goal ?? cur.goal,
          question: parsed.question,
          waiting: parsed.waiting,
          // On "auto" the steps decide when they can: they are written in the conversation's
          // language, while the request may be short, pasted, or the band's own English message.
          lang:
            isAutoLang && (parsed.steps.length > 0 || parsed.waiting !== null)
              ? (guessLang([parsed.goal ?? '', parsed.question ?? '', parsed.waiting ?? '', ...parsed.steps].join(' ')) ?? cur.lang)
              : cur.lang,
        }
      : cur,
  )
  // Nothing starts checked: the star marks what the model would send, and the person picks.
}

export const register: Register = (on, options) => {
  const setting = langOf(options)
  let locale: string | undefined
  /** The labels' language for a turn: the setting, or on "auto" what the request was written in. */
  const langFor = (summary: Summary | null): Lang =>
    setting !== 'auto' ? setting : (summary?.lang ?? detectLang(summary?.request ?? '', locale))

  on('prompt.submit', async ($, e, next) => {
    // Kept in state, not a module variable, so a reload mid-turn does not lose it.
    // A turn the session was woken for (work finished, a schedule fired) still answers the person's last request.
    if (!WAKE_UPS.has(e.origin?.kind)) void update($, lastRequest, () => e.text).catch(() => {})
    // Never let hiding the summary hold up the person's prompt.
    void update($, isHidden, () => true).catch(() => {})
    return next(e)
  })

  /**
   * What the main loop's latest Stop listed as still in flight. The engine
   * raises Stop right before the same turn's `turn.complete`, which takes it.
   */
  let endedWith: string[] | undefined

  /**
   * The surfaces seen drawing this mod's transcript rows. The host may not
   * say that an app draws them (the desktop app draws them unannounced), so
   * the band hears it from the rows themselves: where a surface draws the row,
   * the summary shows there and not again above the prompt. Kept across
   * sessions, so a new one knows from its first turn.
   */
  const drawsRows = new Set<string>()
  /** Ids for summaries the menu starts before any turn finished. */
  let pointedCount = 0

  on('classic.Stop', async ($, e, next) => {
    // A subagent's stop is not the session's.
    if (e.agent_id === undefined) endedWith = inFlightLines(e.background_tasks, e.session_crons)
    return next(e)
  })

  // A reload drops a generation still under way: pick it up again.
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    locale = (await $.env.get('LC_ALL').catch(() => undefined)) || (await $.env.get('LANG').catch(() => undefined))
    const seen = await $.store.get(DRAWS_ROWS_KEY).catch(() => undefined)
    if (Array.isArray(seen)) for (const surface of seen) if (typeof surface === 'string') drawsRows.add(surface)
    const summary = await read($, last).catch(() => null)
    if (summary !== null && summary.steps === null) {
      if (summary.answer !== undefined) {
        void generateSteps($, summary.turnId, summary.request ?? '', summary.answer, setting === 'auto', summary.inFlight, summary.pointed)
      } else {
        await update($, last, cur => (cur !== null && cur.turnId === summary.turnId ? { ...cur, steps: [] } : cur))
      }
    }
    return result
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)

    // Main conversation only, and only turns that actually finished.
    if (e.agentId !== undefined) return result
    // One Stop's list is one turn's: never read again by a later turn.
    const inFlight = endedWith
    endedWith = undefined
    if (e.isAborted || e.reason !== 'answer') {
      return result
    }

    const turnId = e.turnId
    const requestText = await read($, lastRequest).catch(() => '')
    const request = clip(requestText, 4000)
    const answer = clip(e.answer, 8000)
    const lang = setting !== 'auto' ? setting : detectLang(requestText, locale)
    await update($, last, () => ({ turnId, ms: e.durationMs, steps: null, isPlaced: false, request, answer, lang, inFlight }))
    await update($, selected, () => [])
    noteText = ''
    await update($, isHidden, () => false)
    await update($, durations, cur => {
      const entries = Object.entries(cur).slice(-(MAX_ROWS - 1))
      return { ...Object.fromEntries(entries), [turnId]: e.durationMs }
    })

    // Preferred: a row in the transcript right under the answer, outside the prompt box.
    // The band above the prompt shows the summary only on a surface not known to draw
    // that row; the desktop app draws it without the host saying so (see drawsRows).
    const placed = await $.ui.place({ id: turnId }).catch(() => ({ isPlaced: false, requestId: undefined }) as const)
    const rowStands = placed.requestId !== undefined
    if (placed.isPlaced || rowStands) {
      await update($, last, cur => (cur !== null && cur.turnId === turnId ? { ...cur, isPlaced: placed.isPlaced, rowStands } : cur))
    }
    void $.store.set(DRAWS_ROWS_KEY, [...drawsRows]).catch(() => {})

    void generateSteps($, turnId, request, answer, setting === 'auto', inFlight)

    return result
  })

  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    if (e.props.plugin !== 'next-steps') {
      return next(e)
    }

    // This surface draws the rows: the band leaves the summary to them here.
    drawsRows.add(e.surface)
    const ui = $.ui.resolve(e)
    const rowId = e.props.id
    const summary = await read($, last)
    const isCurrent = summary !== null && summary.turnId === rowId && !(await read($, isHidden))

    if (isCurrent) {
      return drawSummary($, ui, summary, false, e.surface !== 'terminal', langFor(summary))
    }

    // An older row, or the latest once dealt with: the duration alone.
    const ms = summary !== null && summary.turnId === rowId ? summary.ms : (await read($, durations))[rowId]
    if (ms === undefined) return next(e)
    return (
      <ui.Box>
        <ui.Text dimColor>✓ {STRINGS[langFor(summary)].done} · {STRINGS[langFor(summary)].took} {formatDuration(ms, langFor(summary))}</ui.Text>
      </ui.Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const summary = await read($, last)
    if (
      e.props.hasSurvey ||
      e.props.isWorking ||
      summary === null ||
      summary.isPlaced ||
      (summary.rowStands === true && drawsRows.has(e.surface)) ||
      (await read($, isHidden))
    ) {
      return next(e)
    }
    // With no steps and no goal (the suggestion call failed) there is nothing to show.
    if (summary.steps !== null && summary.steps.length === 0 && !summary.waiting && (summary.goal ?? (await read($, goal))) === null) {
      return next(e)
    }
    return drawSummary($, $.ui.resolve(e), summary, e.surface === 'terminal', e.surface !== 'terminal', langFor(summary), e.props.bodyColumns)
  })

  /**
   * The texts of the conversation's rows as the desktop draws them, by row id, so
   * a right-click on a message knows what it was on. The menu itself names only
   * the row.
   */
  const rowTexts = new Map<string, string>()
  const keepRowText = (id: string, text: string) => {
    rowTexts.delete(id)
    rowTexts.set(id, text)
    if (rowTexts.size > MAX_ROW_TEXTS) rowTexts.delete(rowTexts.keys().next().value as string)
  }
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface === 'desktop' && e.props.isSummary !== true) keepRowText(e.requestId, e.props.text)
    return next(e)
  })
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    if (e.surface === 'desktop') keepRowText(e.requestId, e.props.text)
    return next(e)
  })

  // A right-click on a message, a selection, a code block or a link: next steps about that part.
  on('ui.render', { component: 'ContextMenu' }, async ($, e, next) => {
    const link = e.props.link !== undefined ? [e.props.link.text, e.props.link.href].filter(x => x !== undefined && x.length > 0).join(' – ') : undefined
    const rowText = e.props.row !== undefined ? rowTexts.get(e.props.row.requestId) : undefined
    const pointed = (e.props.selection?.text ?? e.props.code?.text ?? link ?? rowText ?? '').trim()
    if (pointed.length === 0) return next(e)

    const summary = await read($, last)
    const t = STRINGS[langFor(summary)]
    const { Button, Text } = $.ui.resolve(e)
    const suggest = async () => {
      const cur = await read($, last)
      const part = clip(pointed, MAX_POINTED)
      // The latest turn's summary, row and all, now about the part; a session with no
      // finished turn yet gets one of its own, shown in the band.
      const turnId = cur?.turnId ?? `pointed-${++pointedCount}`
      await update($, last, () => ({
        ...(cur ?? { turnId, ms: 0, isPlaced: false, request: '', answer: '' }),
        turnId,
        steps: null,
        question: null,
        waiting: null,
        pointed: part,
      }))
      await update($, selected, () => [])
      noteText = ''
        await update($, isHidden, () => false)
      void generateSteps($, turnId, cur?.request ?? '', cur?.answer ?? '', setting === 'auto', undefined, part)
    }
    return (
      <Button key="next-steps-from-here" onPress={() => suggest()}>
        {t.fromHere} <Text dimColor>{t.fromHereDetail}</Text>
      </Button>
    )
  })
}
