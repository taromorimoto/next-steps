# Changelog

## 1.2.0 – 2026-12-06

- Picks are numbered in the order you make them: the first step you check shows 1, the next 2, and the sent message lists them in that order. An unpicked checkbox shows +. Your own words in the text field are numbered where you picked them too.
- Nothing starts checked any more. The star (★) still marks what Opus would send next, and Claude's icon what Claude recommended.

## 1.1.0 – 2026-12-06

- In the desktop app, the right-click menu has a row **Suggest next steps from here**. On a selection, a code block, a link or a message, it finds next steps about that part of the conversation and shows them as usual, under a dim line saying which part (↳). Without anything the menu can name under the pointer, there is no row.

## 1.0.0 – 2026-12-06

The first stable release: everything from 0.9.1 to 0.18.0 below, released together.

- **The goal and the next steps**, found by a fork of the session's own conversation after every finished task: each step a short title with a smaller detail under it, the best next request checked (★), Claude's own picks marked with its icon, and milestones (◎) Claude can drive on its own.
- **Questions:** when Claude ends on a question, the band shows it (?) and offers Claude's options as the replies.
- **Waiting:** when the session waits on its own background work (a test run, a build, a subagent, a scheduled check), the band says what it waits for (◷) and suggests nothing until Claude has carried on; a wait Claude is not woken for, such as CI elsewhere, still gets steps.
- **Sending:** pick any steps and your own words in the text field; they go out numbered as the band shows them.
- **Where it shows:** in the conversation under the answer wherever a surface draws that row, the desktop app included, else in the band above the prompt; never in both.
- **Language:** labels follow the conversation (`auto`), or are fixed to English or Finnish.

## 0.18.0 – part of 1.0.0

- While Claude still works on its own (the engine lists background work the session is woken for), the band shows only the goal and what it waits for (◷), with Close: no steps, no text field, no Send. The steps come once Claude has carried on and finished. A wait the session is not woken for, such as a CI run elsewhere, still offers steps that fit it.

## 0.17.1 – part of 1.0.0

- The summary no longer shows twice in the desktop app. The app now draws the turn's row in the conversation itself, without the engine knowing, so the band above the prompt also showed the same summary. Where a surface is seen drawing that row, the band leaves the summary to it; the surfaces seen are remembered across sessions. A surface not seen drawing rows still gets the band.

## 0.17.0 – part of 1.0.0

- The band understands a turn that ends with the session waiting: when background work is still under way (a test run, a build, a subagent, a scheduled check), it shows what the session waits for (◷) and suggests only steps that fit the wait, with no milestones and usually nothing checked. What is still running comes from the engine's own list at the end of the turn; a dev server or a watcher left running on purpose is not a wait.
- A turn the session was woken for (the background work finished, a schedule fired) keeps the person's last request for the labels' language and the fallback call, instead of the engine's notification.

## 0.16.1 – part of 1.0.0

- While the next steps are being found, the band shows only "Getting next steps…": no goal, no Send or Close, no text field.

## 0.16.0 – part of 1.0.0

- The steps that start checked are the ones Opus judges the best next request together, often a single one or none, instead of "one to three", which mostly checked the first two. Claude's icon alone no longer checks a step; for a question, Claude's pick is still checked when Opus picks none.

## 0.15.2 – part of 1.0.0

- On the desktop a step's title and detail sit closer to the checkbox, and the Claude icon or star right after the title: the button's own padding is the only room left there.

## 0.15.1 – part of 1.0.0

- On the desktop a step's detail is inset as far as its title sits inside its button, so the title and the detail start in one column.

## 0.15.0 – part of 1.0.0

- Each step is a short title on one line, the button that picks it, with a smaller dim sentence under it saying what it means. Send sends the title and its detail together. This replaces 0.14.3's wrapping button, which the desktop did not wrap.

## 0.14.3 – part of 1.0.0

- On the desktop a step's text is one button with the text wrapping inside it, so the hover pill covers the whole step instead of the one line under the pointer. The terminal keeps its hand-wrapped lines.

## 0.14.2 – part of 1.0.0

- The Claude icon and the star come after a step's text, so every step's text, and the text field, starts right after its checkbox: a step without a mark no longer leaves a gap.

## 0.14.1 – part of 1.0.0

- A dim step of several lines lights all its lines, and its number, while the pointer is anywhere on the row, instead of only the line under the pointer.

## 0.14.0 – part of 1.0.0

- The sent message numbers each item as the band does: picking steps 1 and 3 sends "1." and "3.", a single step keeps its number too, and your own words come last under the text field's number. Your words alone still go out as typed.

## 0.13.3 – part of 1.0.0

- Send now sends all of the text typed in the field, not only its first letter.

## 0.13.2 – part of 1.0.0

- The text field spans the row, starts in the steps' text column, and shows a small ↵ while focused instead of a blank pill.
- Step markers sit in a slot of fixed width, so unmarked steps' text lines up with the marked ones on the desktop too.

## 0.13.1 – part of 1.0.0

- The text field no longer loses letters or moves the cursor while you type: the band no longer redraws, writing the text back, on every keystroke. Each turn gets a fresh, empty field.

## 0.13.0 – part of 1.0.0

- The checkboxes are numbered (1, 2, 3…, the text field's next in line); a filled one is picked. The terminal keeps ✓, its number shown as the hotkey.

## 0.12.1 – part of 1.0.0

- The text field sits on a row like a step's, with its own checkbox: typing checks it, unchecking keeps the words but leaves them out. It counts in **Send selected** and has no send button of its own.

## 0.12.0 – part of 1.0.0

- A free-text field under the steps: your own words are sent after the picked steps, or alone when none is picked. Enter sends. (Not in the mobile app, which draws no fields yet.)

## 0.11.1 – part of 1.0.0

- A question's replies get Claude's mark on one reply at most, and only one starts checked: listing options is no longer read as recommending them all.
- Rows without a marker keep its place, so every step's text starts in one column.

## 0.11.0 – part of 1.0.0

- A step Claude itself proposed or recommended in the conversation is marked with the Claude icon (✻ in the terminal) and starts checked; the band's own picks keep the star.
- When Claude did not end on a question, the last one or two steps are milestones (◎): a larger piece of the goal for Claude to drive on its own.

## 0.10.0 – part of 1.0.0

- When Claude ends a task with a question, the band shows the question and offers the replies Claude suggested as the choices, its recommendation starred, instead of generic next steps. This covers a question in Claude's text and one asked through a question box.

## 0.9.2 – part of 1.0.0

- On `auto`, the language of the suggested steps decides the labels and the "Do these next:" line, so a Finnish conversation no longer gets English after a short, pasted or English-looking prompt.
- Language guessing weighs common Finnish against common English words instead of calling any three words English.

## 0.9.1 – part of 1.0.0

- The hover wash covers the whole step row, the checkbox included, instead of a strip behind the text.
- Every step's text starts in the same column, starred or not.
- README: a screenshot of the band.

## 0.9.0 – 2026-11-07

- Click a step's text to pick it, not only its checkbox.
- The step row lights up under the pointer.
- Long steps wrap onto several lines, each line part of the click target.

## 0.8.1 – 2026-11-07

- Step rows always keep space between them, so the checkbox buttons no longer overlap.

## 0.8.0 – 2026-11-07

- Each step's checkbox is a button of its own, drawn full size with the surface's chrome, and the step's text beside it wraps instead of being cut short with an ellipsis.
- In a narrow window the Send and Close buttons go on a row of their own above the goal, so the goal gets the full width.

## 0.7.0 – 2026-11-07

- The band no longer shows the task's duration.
- The recommended star sits at the start of the step, right after the checkbox.
- When no goal or steps could be found, the band stays hidden instead of showing a lone Close button.

## 0.6.1 – 2026-11-07

- The duration moves beside the buttons as a compact dim time; the separate "Done" row is gone.
- Larger checkboxes on the desktop app.

## 0.6.0 – 2026-11-07

- Cleaner band: the goal is the title (◎, semibold) with the duration as a small line under it; checkboxes are colored, unpicked steps are dimmed, and the recommended star moves to the end of the row so every step lines up.
- No number chips on the desktop app; on the terminal 1–5 still toggle steps.

## 0.5.2 – 2026-11-07

- Send and Close sit in the band's top-right corner; the "Next steps" heading is gone.
- The band fits without scrolling: the space between step rows is dropped when it would not fit.
- Automatic language no longer falls back to English when the mod reloads during a turn.

## 0.5.1 – 2026-11-07

- More room between the step rows, and larger checkboxes where the surface sizes text (the desktop app).

## 0.5.0 – 2026-11-07

- The band leads with the session's goal (◎ Goal / Tavoite), read from the whole conversation by forking it, and kept stable from turn to turn unless the conversation clearly moves on.
- Suggested steps are chosen to move toward that goal.
- Falls back to the last request and answer when there is nothing to fork or the fork takes over 90 s.

## 0.4.0 – 2026-11-07

- `language` now defaults to `auto`: the labels follow the language of your request (Finnish or English), falling back to the system locale for very short prompts. `en` and `fi` still fix the language.

## 0.3.0 – 2026-11-07

- New `language` setting: `en` (default) or `fi` for Finnish labels. Set it in the `/config` menu, or with `claude plugin configure next-steps@next-steps --values-stdin`.
- README: how to switch the language.

## 0.2.0 – 2026-11-07

- Band labels in English: "Done · took 3m 12s", "Next steps", "Send selected", "Close"; picked steps are sent as "Do these next: …".
- Recommended steps are starred (★) and checked when they arrive, also after the mod reloads mid-generation.
- A generation cut off by a reload starts again; a failed or timed-out (90 s) Opus call shows the duration alone instead of a stuck loading line.
- Space between the step list and the buttons.
- Prefers a row under the answer where a surface draws transcript rows; falls back to the band above the prompt.

## 0.1.0 – 2026-11-07

- First version: task duration and 3–5 pickable next steps from Opus after every finished task.
