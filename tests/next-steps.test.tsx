import { expect, mock, test } from 'claude-code/testing'

const row = (id: string) =>
  ({
    plugin: 'next-steps',
    component: 'Placed',
    props: { id, plugin: 'next-steps' },
  }) as const

/** A step as the band draws it: ☑ for a picked checkbox button, ☐ otherwise, then its title, its mark and its detail. */
const stepRow = async (ui: any, i: number) => {
  const box = await ui.find({ type: 'Button', key: `step-${i}` })
  const find = (node: any): any =>
    node === null || typeof node !== 'object'
      ? undefined
      : node.props?.key === `row-${i}`
        ? node
        : (node.children ?? []).map(find).find((x: any) => x !== undefined)
  const parts: string[] = []
  const walk = (node: any) => {
    if (node === null || typeof node !== 'object') return
    // A transparent star only keeps the column; it is not shown.
    if (node.type === 'Text' && node.props?.color !== 'transparent') {
      const text = (node.children ?? []).filter((c: any) => typeof c === 'string').join('').trim()
      if (text.length > 0) parts.push(text)
    }
    // An icon reads as its alt text; an empty one only keeps the column.
    if (node.type === 'Svg' && String(node.props?.alt ?? '').trim().length > 0) parts.push(node.props.alt === '★' ? '★' : '✻')
    const key = String(node.props?.key)
    if (node.type === 'Button' && (key === `text-${i}` || key.startsWith(`text-${i}-`)) && node.props.label !== undefined) parts.push(node.props.label)
    for (const child of node.children ?? []) walk(child)
  }
  walk(find(await ui.drawn()))
  return `${box?.props.variant === 'primary' ? '☑' : '☐'} ${parts.join(' ')}`
}

const USAGE = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

const finishTurn = ($: any, over: Record<string, unknown> = {}) =>
  $.turn.complete({
    answer: 'Lisäsin kirjautumisen ja testit.',
    durationMs: 192_000,
    isAborted: false,
    turnId: 't1',
    reason: 'answer',
    ...over,
  })

test('a finished turn shows its duration and selectable next steps; the picked ones are sent', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  const submitted: string[] = []
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', (_, e) => ({ value: { isPlaced: true, requestId: e.id } }))
  on('model.complete', () => ({
    value: {
      isAnswered: true,
      text: '```json\n["Lisää uloskirjautuminen", "Kirjoita README", "Aja testit CI:ssä"]\n```',
      usage: USAGE,
    },
  }))
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)
    return { text: e.text }
  })

  await $.prompt.submit({ text: 'Lisää kirjautuminen' } as never)
  await finishTurn($)
  await clock.settle()

  const ui = await $.ui.mount({ ...row('t1'), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^[0-9]/ })).toBeUndefined()
  expect(await stepRow(ui, 0)).toBe('☐ Lisää uloskirjautuminen')

  // Picked last row first: the numbers follow the order of picking, not the rows.
  await ui.press({ key: 'step-2' })
  await ui.press({ key: 'step-0' })
  expect(await stepRow(ui, 2)).toBe('☑ Aja testit CI:ssä')
  expect((await ui.find({ type: 'Button', key: 'step-2' }))?.props.label).toBe('1')
  expect((await ui.find({ type: 'Button', key: 'step-0' }))?.props.label).toBe('2')
  expect((await ui.find({ type: 'Button', key: 'step-1' }))?.props.label).toBe('+')
  expect((await ui.find({ type: 'Button', key: 'send' }))?.props.label).toBe('Send selected (2)')

  await ui.press({ key: 'send' })
  expect(submitted.at(-1)).toBe('Do these next:\n1. Aja testit CI:ssä\n2. Lisää uloskirjautuminen')
  expect(await ui.find({ type: 'Button', key: 'send' })).toBeUndefined()
  expect((await ui.find({ type: 'Text' }))?.text).toBe('✓ Done · took 3m 12s')
  await ui.unmount()
})

test('a subagent turn and an interrupted turn show nothing', async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', (_, e) => ({ value: { isPlaced: true, requestId: e.id } }))
  on('model.complete', () => ({ value: { isAnswered: true, text: '["x"]', usage: USAGE } }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

  await finishTurn($, { agentId: 'a1' })
  await finishTurn($, { turnId: 't2', isAborted: true, reason: 'aborted' })
  await clock.settle()

  const ui = await $.ui.mount({ ...row('t2'), surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
})

test('a failed suggestion call leaves no empty band', async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', (_, e) => ({ value: { isPlaced: true, requestId: e.id } }))
  on('model.complete', () => ({ value: { isAnswered: false, reason: 'empty-reply', usage: USAGE } }))

  await finishTurn($, { durationMs: 45_000 })
  await clock.settle()

  const ui = await $.ui.mount({ ...row('t1'), surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /^[0-9]/ })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'send' })).toBeUndefined()
  await ui.unmount()
})

test('an older row keeps its duration once a newer turn finished', async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', (_, e) => ({ value: { isPlaced: true, requestId: e.id } }))
  on('model.complete', () => ({ value: { isAnswered: true, text: '["a"]', usage: USAGE } }))

  await finishTurn($, { turnId: 'old', durationMs: 5_000 })
  await finishTurn($, { turnId: 'new', durationMs: 65_000 })
  await clock.settle()

  const old = await $.ui.mount({ ...row('old'), surface: 'desktop' })
  expect((await old.find({ type: 'Text' }))?.text).toBe('✓ Done · took 5s')
  expect(await old.find({ type: 'Button', key: 'send' })).toBeUndefined()
  await old.unmount()

  const fresh = await $.ui.mount({ ...row('new'), surface: 'desktop' })
  expect(await fresh.find({ type: 'Text', text: /^[0-9]/ })).toBeUndefined()
  expect(await fresh.find({ type: 'Button', key: 'step-0' })).toBeDefined()
  await fresh.unmount()
})

test('where no surface draws placed rows, the band above the prompt shows the summary', async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.complete', () => ({ value: { isAnswered: true, text: '["Aja testit"]', usage: USAGE } }))

  await finishTurn($, { durationMs: 12_000 })
  await clock.settle()

  const band = await $.ui.mount({
    plugin: 'next-steps',
    component: 'AbovePrompt',
    surface: 'desktop',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 80, scroll: { offset: 0, bodyRows: 20 }, view: {} },
  })
  expect(await band.find({ type: 'Text', text: /^[0-9]/ })).toBeUndefined()
  expect(await stepRow(band, 0)).toBe('☐ Aja testit')
  await band.unmount()
})

test('where the row is placed, the band stays empty', async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', (_, e) => ({ value: { isPlaced: true, requestId: e.id } }))
  on('model.complete', () => ({ value: { isAnswered: true, text: '["a"]', usage: USAGE } }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

  await finishTurn($)
  await clock.settle()

  const band = await $.ui.mount({
    plugin: 'next-steps',
    component: 'AbovePrompt',
    surface: 'desktop',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 80, scroll: { offset: 0, bodyRows: 20 }, view: {} },
  })
  expect((await band.find({ type: 'Text' }))?.text).toBe('engine')
  await band.unmount()
})

const BAND_PROPS = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 80, scroll: { offset: 0, bodyRows: 20 }, view: {} }

test('a model call that rejects leaves no stuck loading line', async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.complete', () => ({ deny: 'model blocked' }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

  await finishTurn($, { durationMs: 97_000 })
  await clock.settle()

  // Nothing found: the band is left to the engine, with no loading line stuck in it.
  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect((await band.find({ type: 'Text' }))?.text).toBe('engine')
  await band.unmount()
})

test('while the steps load, the band shows the loading line alone', { options: { language: 'fi' } }, async ($, on) => {
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  // A fork that has not answered yet.
  on('model.fork', () => new Promise(() => {}))
  await finishTurn($)
  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect((await band.find({ type: 'Text', text: /Haetaan seuraavia askeleita/ }))?.text).toBe('Haetaan seuraavia askeleita…')
  // No goal, no Send or Close, no field: nothing to act on yet.
  expect(await band.findAll({ type: 'Button' })).toEqual([])
  expect(await band.find({ type: 'Input' })).toBeUndefined()
  expect(JSON.stringify(await band.drawn())).not.toContain('◎')
  await band.unmount()
})

test('a reload during generation picks the generation up again, recommended steps starred', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  // What the module before the reload stored: a summary still loading.
  const store = new Map<string, { value: unknown; version: number }>([
    [
      'last',
      {
        value: { turnId: 't9', ms: 97_000, steps: null, isPlaced: false, request: 'Korjaa palkki', answer: 'Korjasin palkin.' },
        version: 1,
      },
    ],
    ['isHidden', { value: false, version: 1 }],
  ])
  on('state.get', (_, e) => ({ value: store.get(e.key) ?? { value: undefined, version: 0 } }))
  on('state.set', (_, e) => {
    const version = (store.get(e.key)?.version ?? 0) + 1
    store.set(e.key, { value: e.value, version })
    return { value: { isSet: true, version } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('model.complete', () => ({
    value: {
      isAnswered: true,
      text: '[{"step": "Testaa palkki", "recommended": true}, {"step": "Siisti koodi", "recommended": false}]',
      usage: USAGE,
    },
  }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()

  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  // The recommended step comes back starred after the reload too, and nothing is checked.
  expect(await stepRow(band, 0)).toBe('☐ Testaa palkki ★')
  expect(await stepRow(band, 1)).toBe('☐ Siisti koodi')
  expect((await band.find({ type: 'Button', key: 'send' }))?.props.label).toBe('Send selected')
  await band.unmount()
})

test('the steps the model recommends are starred, and nothing starts checked', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.complete', () => ({
    value: {
      isAnswered: true,
      text: '[{"step": "Aja testit", "recommended": true}, {"step": "Päivitä README", "recommended": false}, {"step": "Julkaise", "recommended": true}]',
      usage: USAGE,
    },
  }))

  await finishTurn($)
  await clock.settle()

  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect(await stepRow(band, 0)).toBe('☐ Aja testit ★')
  expect(await stepRow(band, 1)).toBe('☐ Päivitä README')
  expect(await stepRow(band, 2)).toBe('☐ Julkaise ★')
  expect((await band.find({ type: 'Button', key: 'send' }))?.props.label).toBe('Send selected')
  await band.unmount()
})

test('language "fi" draws the band in Finnish', { options: { language: 'fi' } }, async ($, on) => {
  const clock = mock.clock(on)
  const submitted: string[] = []
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.complete', () => ({
    value: { isAnswered: true, text: '[{"step": "Aja testit", "recommended": true}, {"step": "Julkaise", "recommended": true}]', usage: USAGE },
  }))
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)
    return { text: e.text }
  })

  await finishTurn($)
  await clock.settle()

  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect(await band.find({ type: 'Text', text: /^[0-9]/ })).toBeUndefined()
  expect((await band.find({ type: 'Button', key: 'send' }))?.props.label).toBe('Lähetä valitut')
  expect((await band.find({ type: 'Button', key: 'dismiss' }))?.props.label).toBe('Sulje')
  await band.press({ key: 'step-0' })
  await band.press({ key: 'step-1' })
  expect((await band.find({ type: 'Button', key: 'send' }))?.props.label).toBe('Lähetä valitut (2)')
  await band.press({ key: 'send' })
  expect(submitted.at(-1)).toBe('Tee seuraavaksi nämä:\n1. Aja testit\n2. Julkaise')
  await band.unmount()
})

const autoTurn = async ($: any, on: any, request: string, steps = '[{"step": "x", "recommended": true}]', submitted: string[] = []) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.complete', () => ({ value: { isAnswered: true, text: steps, usage: USAGE } }))
  on('prompt.submit', (_: unknown, e: { text: string }) => {
    submitted.push(e.text)
    return { text: e.text }
  })
  await $.prompt.submit({ text: request } as never)
  await finishTurn($)
  await clock.settle()
  return $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
}

test('language "auto" (the default) follows a Finnish request', async ($, on) => {
  const band = await autoTurn($, on, 'Voitko lisätä kirjautumisen ja testit')
  expect((await band.find({ type: 'Button', key: 'dismiss' }))?.props.label).toBe('Sulje')
  expect(await band.find({ type: 'Text', text: /^[0-9]/ })).toBeUndefined()
  await band.unmount()
})

test('language "auto" follows an English request', async ($, on) => {
  const band = await autoTurn($, on, 'Please add login and tests')
  expect((await band.find({ type: 'Button', key: 'dismiss' }))?.props.label).toBe('Close')
  await band.unmount()
})

test('language "auto" follows Finnish steps even after an English-looking request', async ($, on) => {
  const submitted: string[] = []
  const band = await autoTurn($, on, 'Do these next: 1. Fix the band', '[{"step": "Tarkista rivinvaihdot", "recommended": true}, {"step": "Julkaise versio", "recommended": true}]', submitted)
  expect((await band.find({ type: 'Button', key: 'dismiss' }))?.props.label).toBe('Sulje')
  await band.press({ key: 'step-0' })
  await band.press({ key: 'step-1' })
  await band.press({ key: 'send' })
  expect(submitted.at(-1)).toBe('Tee seuraavaksi nämä:\n1. Tarkista rivinvaihdot\n2. Julkaise versio')
  await band.unmount()
})

test('language "en" stays English for a Finnish request', { options: { language: 'en' } }, async ($, on) => {
  const band = await autoTurn($, on, 'Voitko lisätä kirjautumisen')
  expect((await band.find({ type: 'Button', key: 'dismiss' }))?.props.label).toBe('Close')
  await band.unmount()
})

test('the band leads with the session goal from a fork of the conversation', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  const forkPrompts: string[] = []
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', (_, e) => {
    forkPrompts.push(e.prompt)
    return {
      value: {
        isAnswered: true,
        text: '{"goal": "Ship a next-steps mod for Claude Code", "steps": [{"step": "Release 0.5.0", "recommended": true}]}',
        usage: USAGE,
      },
    }
  })
  on('model.complete', () => ({ deny: 'the fork answered; no fallback expected' }))

  await finishTurn($, { turnId: 'a' })
  await clock.settle()

  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect((await band.find({ type: 'Text', text: /Ship a next-steps mod/ }))?.text).toBe('◎ Ship a next-steps mod for Claude Code')
  expect(await stepRow(band, 0)).toBe('☐ Release 0.5.0 ★')
  await band.unmount()

  // The next turn asks with the goal found so far, so it stays stable.
  await finishTurn($, { turnId: 'b' })
  await clock.settle()
  expect(forkPrompts[0]).not.toContain('The goal noted so far')
  expect(forkPrompts[1]).toContain('The goal noted so far: "Ship a next-steps mod for Claude Code"')
})

test('with nothing to fork, the last request and answer give the goal and steps', { options: { language: 'fi' } }, async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', () => ({ value: { isAnswered: false, reason: 'nothing-to-fork', usage: USAGE } }))
  on('model.complete', () => ({
    value: { isAnswered: true, text: '{"goal": "Kauppalista-sovellus valmiiksi", "steps": [{"step": "Lisää jakaminen", "recommended": true}]}', usage: USAGE },
  }))

  await finishTurn($)
  await clock.settle()

  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect((await band.find({ type: 'Text', text: /Kauppalista/ }))?.text).toBe('◎ Kauppalista-sovellus valmiiksi')
  expect(await stepRow(band, 0)).toBe('☐ Lisää jakaminen ★')
  await band.unmount()
})

test('a narrow band puts the buttons above the goal; a wide one beside it', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', () => ({
    value: { isAnswered: true, text: '{"goal": "A long goal that would wrap in a narrow column", "steps": [{"step": "One", "recommended": true}]}', usage: USAGE },
  }))

  await finishTurn($)
  await clock.settle()

  const narrow = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: { ...BAND_PROPS, bodyColumns: 50 } })
  const narrowTree = JSON.stringify(await narrow.drawn())
  expect(narrowTree.indexOf('Send selected')).toBeLessThan(narrowTree.indexOf('A long goal'))
  await narrow.unmount()

  const wide = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: { ...BAND_PROPS, bodyColumns: 140 } })
  const wideTree = JSON.stringify(await wide.drawn())
  expect(wideTree.indexOf('A long goal')).toBeLessThan(wideTree.indexOf('Send selected'))
  await wide.unmount()
})

test('the step rows draw on every surface, with hotkeys on the terminal alone', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', () => ({ value: { isAnswered: true, text: '{"goal": "G", "steps": [{"step": "One", "recommended": true}]}', usage: USAGE } }))

  await finishTurn($)
  await clock.settle()

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface, props: BAND_PROPS })
    expect(await stepRow(band, 0)).toBe('☐ One ★')
    expect((await band.find({ type: 'Button', key: 'step-0' }))?.props.hotkey).toBe(surface === 'terminal' ? '1' : undefined)
    await band.unmount()
  }
})

test('a step is a short title that toggles it, with a smaller detail under it, and lights the whole row on hover', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  const submitted: string[] = []
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', () => ({
    value: {
      isAnswered: true,
      text: JSON.stringify({
        goal: 'G',
        steps: [
          { step: 'Package the files', detail: 'Zip the body, lid and rubber STL files so a friend can print them' },
          { step: 'Package the body, lid and rubber STL files into a zip for a friend' },
        ],
      }),
      usage: USAGE,
    },
  }))
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)
    return { text: e.text }
  })

  await finishTurn($)
  await clock.settle()
  // The fork is asked for short titles with a detail each.
  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: { ...BAND_PROPS, bodyColumns: 50 } })
  const rowOf = (node: any, key: string): any =>
    node === null || typeof node !== 'object'
      ? undefined
      : node.props?.key === key
        ? node
        : (node.children ?? []).map((c: any) => rowOf(c, key)).find((x: any) => x !== undefined)
  const row = rowOf(await band.drawn(), 'row-0')
  // A step with no mark is its checkbox and its text alone: nothing between them.
  expect(row.children.map((c: any) => c.type)).toEqual(['Button', 'Box'])
  // The title is one button on one line, so the desktop's pill under the pointer covers all of it.
  const title = rowOf(row, 'text-0')
  expect(title.type).toBe('Button')
  expect(title.props.label).toBe('Package the files')
  // The detail is smaller, dim text under the title, wrapping as it needs.
  const texts: any[] = []
  const collectTexts = (node: any) => {
    if (node === null || typeof node !== 'object') return
    if (node.type === 'Text') texts.push(node)
    for (const child of node.children ?? []) collectTexts(child)
  }
  collectTexts(row)
  const detail = texts.find(x => x.props?.size === 'caption')
  expect(detail.type).toBe('Text')
  expect(detail.props).toMatchObject({ size: 'caption', dimColor: true, wrap: 'wrap' })
  // Inset as far as the desktop pads the title inside its button, so the two start in one column.
  expect(rowOf(row, 'detail-0').props.paddingLeft).toBe(1)
  // The button's own padding is the only room between checkbox, title and mark: no gap on top.
  expect(row.props.columnGap).toBe(0)
  expect(row.children[1].children[0].props.columnGap).toBe(0)
  expect(await stepRow(band, 0)).toBe('☐ Package the files Zip the body, lid and rubber STL files so a friend can print them')
  // A dim step lights, its number too, while the pointer is anywhere on the row.
  expect(title.hover).toEqual({ dimColor: false })
  expect(row.children[0].hover).toEqual({ dimColor: false })
  expect(JSON.stringify(row)).toContain('rgba(127, 127, 127, 0.16)')
  // The terminal splits a title too long for the line into lines that together hold it all.
  const term = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'terminal', props: { ...BAND_PROPS, bodyColumns: 50 } })
  const lines = (await term.findAll({ type: 'Button' })).filter((b: { key?: string }) => b.key?.startsWith('text-1-'))
  expect(lines.length).toBeGreaterThan(1)
  expect(await stepRow(term, 1)).toBe('☐ Package the body, lid and rubber STL files into a zip for a friend')
  await term.unmount()
  // A press on the title toggles the step as the checkbox does; Send sends the title with its detail.
  await band.press({ key: 'text-0' })
  expect((await stepRow(band, 0)).startsWith('☑ ')).toBe(true)
  await band.press({ key: 'send' })
  expect(submitted.at(-1)).toBe('1. Package the files – Zip the body, lid and rubber STL files so a friend can print them')
  await band.unmount()

})

test('when Claude ends on a question, the band shows it with the replies Claude offered', { options: { language: 'fi' } }, async ($, on) => {
  const clock = mock.clock(on)
  const forkPrompts: string[] = []
  const submitted: string[] = []
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', (_, e) => {
    forkPrompts.push(e.prompt)
    return {
      value: {
        isAnswered: true,
        text: '{"goal": "Paranna next-steps-palkkia", "question": "Kumpi ulkoasu otetaan käyttöön?", "steps": [{"step": "Ota käyttöön paneeli", "recommended": false, "claude": true}, {"step": "Ota käyttöön palkki", "recommended": false}]}',
        usage: USAGE,
      },
    }
  })
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)
    return { text: e.text }
  })

  await finishTurn($)
  await clock.settle()
  expect(forkPrompts[0]).toContain('"question"')

  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect((await band.find({ type: 'Text', text: /Kumpi ulkoasu/ }))?.text).toBe('? Kumpi ulkoasu otetaan käyttöön?')
  // Claude's own pick wears the Claude icon and starts checked.
  expect(await stepRow(band, 0)).toBe('☐ Ota käyttöön paneeli ✻')
  const svgs: any[] = []
  const walk = (node: any) => {
    if (node === null || typeof node !== 'object') return
    if (node.type === 'Svg') svgs.push(node)
    for (const child of node.children ?? []) walk(child)
  }
  walk(await band.drawn())
  const mark = svgs[0]
  expect(mark?.props.alt).toBe('Clauden suositus')
  expect(mark?.props.source).toContain('#D97757')
  expect(await stepRow(band, 1)).toBe('☐ Ota käyttöön palkki')
  // One reply goes out under its number, with no "do these next" line around it.
  await band.press({ key: 'step-0' })
  await band.press({ key: 'send' })
  expect(submitted.at(-1)).toBe('1. Ota käyttöön paneeli')
  await band.unmount()
})

test('a turn that ends without a question shows no question line', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', () => ({
    value: { isAnswered: true, text: '{"goal": "Ship it", "question": null, "steps": [{"step": "Release", "recommended": true}]}', usage: USAGE },
  }))
  await finishTurn($)
  await clock.settle()
  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect(await band.find({ type: 'Text', text: /^\? / })).toBeUndefined()
  await band.unmount()
})

test('the terminal marks Claude\'s own pick with ✻ and the band\'s with ★', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', () => ({
    value: {
      isAnswered: true,
      text: '{"goal": "Ship it", "steps": [{"step": "Fix it here", "recommended": true, "claude": true}, {"step": "Add a test", "recommended": true}, {"step": "Later", "recommended": false}]}',
      usage: USAGE,
    },
  }))
  await finishTurn($)
  await clock.settle()
  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'terminal', props: BAND_PROPS })
  expect(await stepRow(band, 0)).toBe('☐ Fix it here ✻')
  expect(await stepRow(band, 1)).toBe('☐ Add a test ★')
  expect(await stepRow(band, 2)).toBe('☐ Later')
  await band.unmount()
})

test('without a question, the last steps can be milestones toward the goal, marked ◎', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  const forkPrompts: string[] = []
  const submitted: string[] = []
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', (_, e) => {
    forkPrompts.push(e.prompt)
    return {
      value: {
        isAnswered: true,
        text: '{"goal": "Ship a login flow", "question": null, "steps": [{"step": "Add a logout test", "recommended": true}, {"step": "Take the login flow to done: tests, docs and a release", "milestone": true}]}',
        usage: USAGE,
      },
    }
  })
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)
    return { text: e.text }
  })
  await finishTurn($)
  await clock.settle()
  expect(forkPrompts[0]).toContain('"milestone": true')
  // Each step is asked for as a short title with a detail sentence.
  expect(forkPrompts[0]).toContain('"detail": "one sentence"')

  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect(await stepRow(band, 0)).toBe('☐ Add a logout test ★')
  expect(await stepRow(band, 1)).toBe('☐ ◎ Take the login flow to done: tests, docs and a release')
  // Unpicked checkboxes carry no number; the mark is drawn, not sent.
  expect((await band.find({ type: 'Button', key: 'step-0' }))?.props.label).toBe('+')
  expect((await band.find({ type: 'Button', key: 'note-pick' }))?.props.label).toBe('+')
  await band.press({ key: 'step-1' })
  expect((await band.find({ type: 'Button', key: 'step-1' }))?.props.label).toBe('1')
  await band.press({ key: 'send' })
  expect(submitted.at(-1)).toBe('1. Take the login flow to done: tests, docs and a release')
  await band.unmount()
})

test('Claude\'s mark and the star check nothing: the star marks what the model would send next', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  const forkPrompts: string[] = []
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', (_, e) => {
    forkPrompts.push(e.prompt)
    return {
      value: {
        isAnswered: true,
        text: '{"goal": "Ship it", "steps": [{"step": "Refactor the band", "claude": true}, {"step": "Add a test"}, {"step": "Release 1.0", "recommended": true}]}',
        usage: USAGE,
      },
    }
  })
  await finishTurn($)
  await clock.settle()
  // The prompt asks for the best next request, not for the first steps.
  expect(forkPrompts[0]).toContain('never mark a step because it comes first')
  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect(await stepRow(band, 0)).toBe('☐ Refactor the band ✻')
  expect(await stepRow(band, 1)).toBe('☐ Add a test')
  expect(await stepRow(band, 2)).toBe('☐ Release 1.0 ★')
  expect((await band.find({ type: 'Button', key: 'send' }))?.props.label).toBe('Send selected')
  await band.unmount()
})

test('a question with several replies Claude listed marks only one, and checks none', { options: { language: 'fi' } }, async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', () => ({
    value: {
      isAnswered: true,
      text: '{"goal": "Julkaise SupaDojo", "question": "Julkaisenko korjaukset tuotantoon?", "steps": [{"step": "Julkaise korjaukset", "recommended": true, "claude": true}, {"step": "Ei vielä, odota", "recommended": true, "claude": true}, {"step": "Julkaise vain web"}]}',
      usage: USAGE,
    },
  }))
  await finishTurn($)
  await clock.settle()
  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect(await stepRow(band, 0)).toBe('☐ Julkaise korjaukset ✻')
  expect(await stepRow(band, 1)).toBe('☐ Ei vielä, odota')
  expect(await stepRow(band, 2)).toBe('☐ Julkaise vain web')
  expect((await band.find({ type: 'Button', key: 'send' }))?.props.label).toBe('Lähetä valitut')
  await band.unmount()
})

test('the band\'s own field adds the person\'s words to the picked steps, or sends them alone', { options: { language: 'fi' } }, async ($, on) => {
  const clock = mock.clock(on)
  const submitted: string[] = []
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', () => ({
    value: { isAnswered: true, text: '{"goal": "Julkaise", "steps": [{"step": "Aja testit", "recommended": true}, {"step": "Julkaise"}]}', usage: USAGE },
  }))
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)
    return { text: e.text }
  })
  await finishTurn($)
  await clock.settle()

  let band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  const field = await band.find({ type: 'Input' })
  expect(field?.props.placeholder).toBe('Lisää omin sanoin…')
  // No value of its own: a redraw never writes over what is being typed.
  expect(field?.props.value).toBeUndefined()
  // Typing checks the field's own checkbox; Send then adds the words in the order picked.
  expect((await band.find({ type: 'Button', key: 'note-pick' }))?.props.variant).toBe('secondary')
  await band.press({ key: 'step-0' })
  await band.input({ key: String(field!.key), text: 'Käytä', kind: 'change' })
  await band.input({ key: String(field!.key), text: 'Käytä stagingia ensin', kind: 'change' })
  expect((await band.find({ type: 'Button', key: 'note-pick' }))?.props.variant).toBe('primary')
  expect((await band.find({ type: 'Button', key: 'send' }))?.props.label).toBe('Lähetä valitut (2)')
  // Unchecked, the words stay in the field but are not sent.
  await band.press({ key: 'note-pick' })
  expect((await band.find({ type: 'Button', key: 'send' }))?.props.label).toBe('Lähetä valitut (1)')
  // Picked again, the words go last: after the step picked before them.
  await band.press({ key: 'note-pick' })
  expect((await band.find({ type: 'Button', key: 'note-pick' }))?.props.label).toBe('2')
  await band.press({ key: 'send' })
  expect(submitted.at(-1)).toBe('Tee seuraavaksi nämä:\n1. Aja testit\n2. Käytä stagingia ensin')
  await band.unmount()

  // Next turn: nothing picked, Enter in the field sends the words alone, and the field starts empty.
  await finishTurn($, { turnId: 't2' })
  await clock.settle()
  band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  // A new turn draws a new, empty field.
  const next = await band.find({ type: 'Input' })
  expect(next?.key).not.toBe(field?.key)
  expect((await band.find({ type: 'Button', key: 'note-pick' }))?.props.variant).toBe('secondary')
  await band.input({ key: String(next!.key), text: 'Tee jotain muuta' })
  expect(submitted.at(-1)).toBe('Tee jotain muuta')
  await band.unmount()

  // Send right after typing sends every letter, not only the first: only the
  // first one redraws the band, the rest must still reach Send.
  await finishTurn($, { turnId: 't3' })
  await clock.settle()
  band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  const third = await band.find({ type: 'Input' })
  // Words typed first and a step picked after them: the words come first.
  await band.input({ key: String(third!.key), text: 'T', kind: 'change' })
  await band.input({ key: String(third!.key), text: 'Te', kind: 'change' })
  await band.input({ key: String(third!.key), text: 'Testi testi', kind: 'change' })
  await band.press({ key: 'step-0' })
  await band.press({ key: 'send' })
  expect(submitted.at(-1)).toBe('Tee seuraavaksi nämä:\n1. Testi testi\n2. Aja testit')
  await band.unmount()
})

test('a turn that ends with background work in flight tells the model, and the band says what the session waits for', { options: { language: 'fi' } }, async ($, on) => {
  const clock = mock.clock(on)
  const forkPrompts: string[] = []
  const replies = [
    '{"goal": "Kirjautuminen valmiiksi", "question": null, "waiting": "Testiajo on vielä käynnissä taustalla", "steps": [{"step": "Kirjoita README", "detail": "Ei riipu testien tuloksesta."}]}',
    '{"goal": "Kirjautuminen valmiiksi", "question": null, "waiting": null, "steps": [{"step": "Julkaise versio", "recommended": true}]}',
  ]
  on('turn.complete', () => ({ text: '' }))
  on('classic.Stop', () => ({}))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', (_, e) => {
    forkPrompts.push(e.prompt)
    return { value: { isAnswered: true, text: replies[Math.min(forkPrompts.length, replies.length) - 1]!, usage: USAGE } }
  })
  on('model.complete', () => ({ deny: 'the fork answered; no fallback expected' }))

  // The engine raises Stop right before the turn's end: what it lists is still running.
  await $.classic.Stop({
    stop_hook_active: false,
    background_tasks: [{ id: 'b1', type: 'shell', status: 'running', description: 'Run the test suite', command: 'npm test' }],
    session_crons: [{ id: 'c1', schedule: '*/5 * * * *', recurring: false, prompt: 'Check the deploy' }],
  })
  await finishTurn($, { turnId: 'a' })
  await clock.settle()
  expect(forkPrompts[0]).toContain('- shell (running): Run the test suite [npm test]')
  expect(forkPrompts[0]).toContain('- scheduled wake-up (*/5 * * * *): Check the deploy')
  expect(forkPrompts[0]).toContain('"waiting": "..." or null')
  expect(forkPrompts[0]).toContain('set "steps" to [] and suggest nothing yet')

  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect((await band.find({ type: 'Text', text: /Testiajo/ }))?.text).toBe('◷ Testiajo on vielä käynnissä taustalla')
  // Claude carries on by itself: nothing to send yet, so no steps, no field, no Send.
  expect(await band.find({ type: 'Button', key: 'step-0' })).toBeUndefined()
  expect(await band.find({ type: 'Button', key: 'send' })).toBeUndefined()
  expect(await band.find({ type: 'Button', key: 'note-pick' })).toBeUndefined()
  expect((await band.find({ type: 'Button', key: 'dismiss' }))?.props.label).toBe('Sulje')
  await band.unmount()

  // The work finished and woke the session: the next turn's Stop lists nothing.
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [], session_crons: [] })
  await finishTurn($, { turnId: 'b' })
  await clock.settle()
  expect(forkPrompts[1]).toContain('no background work of this session still in flight')
  expect(forkPrompts[1]).not.toContain('npm test')
  const after = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect(await after.find({ type: 'Text', text: /^◷/ })).toBeUndefined()
  expect(await stepRow(after, 0)).toBe('☐ Julkaise versio ★')
  await after.unmount()

  // A subagent's Stop is not the session's, and a turn with no Stop heard claims nothing.
  await $.classic.Stop({
    stop_hook_active: false,
    agent_id: 'a1',
    agent_type: 'Explore',
    background_tasks: [{ id: 'b2', type: 'shell', status: 'running', description: 'A subagent build', command: 'make' }],
    session_crons: [],
  })
  await finishTurn($, { turnId: 'c' })
  await clock.settle()
  expect(forkPrompts[2]).not.toContain('A subagent build')
  expect(forkPrompts[2]).not.toContain('The engine report')
  expect(forkPrompts[2]).not.toContain('the engine reported')
})

test('with nothing to fork, the last request and answer are read with what was still in flight', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  const prompts: string[] = []
  on('turn.complete', () => ({ text: '' }))
  on('classic.Stop', () => ({}))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', () => ({ value: { isAnswered: false, reason: 'nothing-to-fork', usage: USAGE } }))
  on('model.complete', (_, e) => {
    prompts.push(e.prompt)
    return {
      value: {
        isAnswered: true,
        text: '{"goal": "Ship the importer", "question": null, "waiting": "The review subagent is still running", "steps": [{"step": "Draft the changelog"}]}',
        usage: USAGE,
      },
    }
  })

  on('prompt.submit', (_, e) => ({ text: e.text }))

  await $.prompt.submit({ text: 'Ship the importer' } as never)
  // The engine's own wake-up is not the person's request.
  await $.prompt.submit({ text: '<task-notification>b1 finished</task-notification>', origin: { kind: 'task-notification' } } as never)
  await $.classic.Stop({
    stop_hook_active: false,
    background_tasks: [{ id: 's1', type: 'subagent', status: 'running', description: 'Review the importer', agent_type: 'general-purpose' }],
    session_crons: [],
  })
  await finishTurn($)
  await clock.settle()
  expect(prompts[0]).toContain('- subagent general-purpose (running): Review the importer')
  expect(prompts[0]).toContain('<request>\nShip the importer\n</request>')
  expect(prompts[0]).not.toContain('task-notification')

  // The line reads the same on the terminal.
  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'terminal', props: BAND_PROPS })
  expect((await band.find({ type: 'Text', text: /review subagent/ }))?.text).toBe('◷ The review subagent is still running')
  await band.unmount()
})

test('where a surface draws the transcript row, the summary shows there and not again in the band', { options: { language: 'fi' } }, async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  // The row stands, but the host has not heard that an app draws it.
  on('ui.place', (_, e) => ({ value: { isPlaced: false, requestId: `r-${e.id}`, reason: 'no attached app said it draws placed rows' } }))
  on('model.complete', () => ({ value: { isAnswered: true, text: '{"goal": "Kirjautuminen valmiiksi", "question": null, "steps": [{"step": "Aja testit", "recommended": true}]}', usage: USAGE } }))

  await finishTurn($, { turnId: 'a' })
  await clock.settle()
  // Before any surface drew a row, the band still shows the summary.
  const before = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect(await before.find({ type: 'Button', key: 'send' })).toBeDefined()
  await before.unmount()

  // The desktop draws the row: the summary is there, and the band leaves it alone.
  const placedRow = await $.ui.mount({ ...row('a'), surface: 'desktop' })
  expect(await stepRow(placedRow, 0)).toBe('☐ Aja testit ★')
  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect(await band.find({ type: 'Button', key: 'send' })).toBeUndefined()
  await band.unmount()

  // A surface not seen drawing rows keeps the band.
  const phone = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'mobile', props: BAND_PROPS })
  expect(await phone.find({ type: 'Button', key: 'send' })).toBeDefined()
  await phone.unmount()
  await placedRow.unmount()
})

test('waiting on something the session is not woken for, such as CI elsewhere, still offers steps', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  on('turn.complete', () => ({ text: '' }))
  on('classic.Stop', () => ({}))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', () => ({
    value: { isAnswered: true, text: '{"goal": "Ship it", "question": null, "waiting": "CI is still running on GitHub", "steps": [{"step": "Check the CI run"}]}', usage: USAGE },
  }))
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [], session_crons: [] })
  await finishTurn($)
  await clock.settle()
  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect((await band.find({ type: 'Text', text: /CI is still/ }))?.text).toBe('◷ CI is still running on GitHub')
  expect(await stepRow(band, 0)).toBe('☐ Check the CI run')
  await band.unmount()
})

const MENU = { plugin: 'next-steps', surface: 'desktop', component: 'ContextMenu' } as const

test('the right-click menu offers next steps about the part clicked, and the band shows them', { options: { language: 'fi' } }, async ($, on) => {
  const clock = mock.clock(on)
  const forkPrompts: string[] = []
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', (_, e) => {
    forkPrompts.push(e.prompt)
    return forkPrompts.length === 1
      ? { value: { isAnswered: true, text: '{"goal": "Kirjautuminen valmiiksi", "question": null, "waiting": null, "steps": [{"step": "Julkaise versio"}]}', usage: USAGE } }
      : { value: { isAnswered: true, text: '{"goal": "Kirjautuminen valmiiksi", "question": null, "waiting": null, "steps": [{"step": "Lisää aikakatkaisu", "detail": "Istunto päättyy 30 min jälkeen.", "recommended": true}]}', usage: USAGE } }
  })
  on('model.complete', () => ({ deny: 'the fork answered; no fallback expected' }))

  await finishTurn($, { turnId: 'a' })
  await clock.settle()

  // Nothing under the pointer that the menu can name: no row.
  const empty = await $.ui.mount({ ...MENU, props: {} })
  expect(await empty.find({ type: 'Button' })).toBeUndefined()
  await empty.unmount()

  // A selection: the row, and pressing it asks for steps about that part.
  const menu = await $.ui.mount({ ...MENU, props: { selection: { text: 'Istunto ei vanhene koskaan.' } } })
  const item = await menu.find({ type: 'Button', key: 'next-steps-from-here' })
  expect(item).toBeDefined()
  await menu.press({ key: 'next-steps-from-here' })
  await clock.settle()
  await menu.unmount()

  expect(forkPrompts[1]).toContain('<pointed>\nIstunto ei vanhene koskaan.\n</pointed>')
  expect(forkPrompts[1]).toContain('next steps about the part the user pointed at')
  const band = await $.ui.mount({ plugin: 'next-steps', component: 'AbovePrompt', surface: 'desktop', props: BAND_PROPS })
  expect((await band.find({ type: 'Text', text: /^↳/ }))?.text).toBe('↳ Kohdasta: “Istunto ei vanhene koskaan.”')
  expect(await stepRow(band, 0)).toBe('☐ Lisää aikakatkaisu ★ Istunto päättyy 30 min jälkeen.')
  await band.unmount()
})

test('a right-click on a message the desktop drew asks about that message', { options: { language: 'en' } }, async ($, on) => {
  const clock = mock.clock(on)
  const forkPrompts: string[] = []
  on('turn.complete', () => ({ text: '' }))
  on('ui.place', () => ({ value: { isPlaced: false, reason: 'no attached surface draws placed rows yet' } }))
  on('model.fork', (_, e) => {
    forkPrompts.push(e.prompt)
    return { value: { isAnswered: true, text: '{"goal": "Ship it", "question": null, "waiting": null, "steps": [{"step": "Add a retry"}]}', usage: USAGE } }
  })

  // The desktop draws an answer; a right-click on it names only its row.
  const message = await $.ui.mount({ plugin: 'next-steps', component: 'AssistantMessage', surface: 'desktop', requestId: 'm1', props: { text: 'The upload fails on large files.', isFirstOfReply: true } } as never)
  await message.unmount()
  const menu = await $.ui.mount({ ...MENU, props: { row: { component: 'AssistantMessage', requestId: 'm1' } } })
  expect((await menu.find({ type: 'Button', key: 'next-steps-from-here' }))?.text).toContain('Suggest next steps from here')
  await menu.press({ key: 'next-steps-from-here' })
  await clock.settle()
  await menu.unmount()
  expect(forkPrompts.at(-1)).toContain('<pointed>\nThe upload fails on large files.\n</pointed>')

  // A row the mod never saw drawn: no menu row.
  const unknown = await $.ui.mount({ ...MENU, props: { row: { component: 'AssistantMessage', requestId: 'm9' } } })
  expect(await unknown.find({ type: 'Button' })).toBeUndefined()
  await unknown.unmount()
})
