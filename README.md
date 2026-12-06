# next-steps

A Claude Code mod that shows, every time Claude finishes a task:

- **the goal of the session**, as Opus reads it from the whole conversation, kept stable from task to task, and
- **3–5 suggested next steps** that move toward that goal, each a short title on one line with a smaller sentence under it saying what it means. Opus checks the steps it judges the best next request, often just one, and marks them with a star (★); a step Claude itself proposed or recommended in the conversation ends in the Claude icon (✻ in the terminal), checked only when Opus agrees. The last one or two are often **milestones** (◎): a bigger piece of the goal that Claude can drive on its own, choosing the smaller steps itself. Pick any combination and press **Send selected** to send them as your next prompt, each under the number it has in the band, its title and its detail together. A text field under the steps, with its own checkbox, takes your own words: typing checks it, and they are sent after the picked steps under the field's number, or alone as typed if none is picked (Enter sends too).

When Claude ends a task with a question (*"Should I fix this here or in a new PR?"*), the band shows that question (**?**) and turns the options Claude offered into the choices, with Claude's own recommendation marked with the Claude icon. A single picked reply is sent under its number, with no list heading.

When a task ends with the session **waiting on work still under way** (a test run or a build in the background, a subagent, a scheduled check), the band says so (**◷** *"The tests are still running; Claude reports back when they are done"*) and suggests nothing yet: the steps come once Claude has carried on and finished. A wait Claude is not woken for, such as a CI run elsewhere, still gets steps that fit it. It knows what is running from the engine's own list of the session's background work and scheduled wake-ups at the end of the turn; something left running on purpose, such as a dev server, is not a wait.

In the desktop app you can also ask for next steps about one part of the conversation: right-click a message, a selection, a code block or a link and pick **Suggest next steps from here**. The steps then say which part they are about (↳).

![The next-steps band in the Claude desktop app, labels in Finnish](docs/band.png)

The same band, drawn as text:

```
◎ Ship a login flow with tests                 [ Send selected (2) ]  [ Close ]

[1] Run the tests in CI ✻        (1 and 3 picked, drawn filled)
    Check the new login tests pass on every platform
[2] Update the README
    Document the login flow and its settings
[3] Add logout ★
    A button in the header that ends the session
[4] ◎ Finish the login flow
    Tests, docs and a release, with Claude choosing the smaller steps
[5] [ Add your own words…                                                  ]
```

The suggested steps follow the language of your request.

## Install

At the prompt of a terminal session:

```
/plugin install next-steps --marketplace taromorimoto/next-steps
```

Answer `y` to add the marketplace, then pick a scope (user scope keeps it on in every session).

From a shell:

```
claude plugin install next-steps --marketplace taromorimoto/next-steps
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `taromorimoto/next-steps`, then Add plugin.

## Language

By default (`auto`) the labels follow the language of the conversation: the suggested steps' language when it is clear, else your request's (an undecided prompt falls back to your system locale, else English). To fix the language, set the `language` option to `en` or `fi`, either in the `/config` menu or from a shell:

```
echo '{"language":"fi"}' | claude plugin configure next-steps@next-steps --values-stdin
```

The suggested steps always follow the language of your request.

## Where it shows

- **Claude Code terminal and desktop app:** in the conversation, right under the answer. Where a surface does not draw such rows, it shows in the band right above the prompt box instead.
- Click a step's checkbox or its text to pick it; the row lights up under the pointer. On the terminal, press 1–5.
- Interrupted turns and subagent work show nothing.

## Cost

Each finished task makes one extra model call: a fork of the session's own conversation, so the goal and steps see everything said so far. It runs on the session's model and reuses the prompt cache the session just warmed; with nothing to fork it falls back to one Opus call (low effort) over your last request and Claude's answer.

## License

MIT
