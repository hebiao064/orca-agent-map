# Agent Map

A transit map of your Orca agents in the right sidebar: who started whom, what each one is doing
now, which tools it uses, and roughly how long is left. 中文说明在后半部分。

![The map with made-up agents](design/preview.png)

- It shows the workspace on screen: its agents and everyone in their teams, wherever they work. The line at the
  top says what is going on in other workspaces, in orange when an agent there waits for you; click it to see all.
- Each coordinator is a station and each agent it started is a line from it. An agent you opened
  yourself is a short line of its own. Subagents are thin branches.
- Waiting, failed, late and busy agents come first, whoever started them. Your own finished agents fold into one row beside a coordinator's work.
- The river is now. The track beyond it is the time left; longer means longer, but not to scale.
- Orange `?`: waiting for you. Red `×`: failed. Orange dots: late. Check mark: finished. Dash: stopped.
- An agent that gave no estimate says **No estimate**. The map never guesses one.
- The logo before a name says which agent it is: Claude, Codex, Grok and others.
- Chinese and English. It follows Orca's language; change it at the bottom of the panel.

## Install

```sh
orca plugin system on
orca plugin install hebiao064/orca-agent-map@main
```

`@main` lets `orca plugin update <key>` follow new versions; without it the install stays on one commit.

Orca lists the access it needs and the command that approves it. `orca plugin disable <key>` turns it
off and `orca plugin uninstall <key>` removes it with its saved data; `orca plugin list` shows the key.

## Report time and tools at the start

One line, updated whenever the plan changes:

```
ETA 40m | tools: Chrome, Python | Building the login form
```

| Agent | Where the line goes |
|---|---|
| Dispatched by a coordinator | `orca orchestration task-update --note 'ETA 40m \| tools: Chrome, Python \| Building the login form'` |
| Opened by you | `orca worktree set --worktree active --comment "ETA 40m @$(date +%H:%M) \| tools: Chrome, Python \| Building the login form"` |
| Subagent | Start its description with the time: `~5m Compare home pages` |

A workspace note needs the clock time, so that a leftover note is never taken for a new estimate. It
counts only while a single agent you opened is working in that workspace.

## What it reads, and what it costs

The worker runs three commands, all of which only read: `orca worktree ps`, `orca orchestration
worker-list` and `orca orchestration dispatch-show`.

- Nothing is read while the panel is closed or hidden.
- Open, it runs `orca worktree ps` every 3 seconds, which is also how it notices that you switched
  workspaces. After a status change it reads sooner, at most every 2 seconds. The worker list is read once a
  minute or when a state changes, and running tasks' notes every 20 seconds.
- One command takes about 0.1 seconds, 0.02 seconds of processor time and 50 MB while it runs. At
  most three run at once.
- Nothing leaves the computer. Text that looks like a key, password, email, web address or server
  address is hidden before it reaches the panel.
- It stores the start times, estimates, tools and short progress notes of recent agents, because Orca
  clears a note once a task ends. No conversations. Entries go after 7 days.
- It cannot start, stop, message or change any agent.

## Limits

- Finished subagents disappear, because Orca stops listing them.
- The number of minutes is the agent's own guess.

## Development

```sh
orca plugin check .
orca plugin test .
```

## License and credits

[MIT](LICENSE).

Agent logos come from [Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT License, Copyright (c)
2023 LobeHub, [full text](src/panel/logos.LICENSE.txt)). The logos are trademarks of their owners.

## 中文说明

右侧栏里的 agent 地铁图：谁派了谁、各自在做什么、在用什么工具、大概还要多久。

- 只画当前工作区：里面的 agent，加上和它们同一个团队的，不管在哪个工作区干活。顶部那一行说明其他工作区的情况，有 agent 在等你时变成橙色；点一下看全部。
- 总管是车站，它派出的每个 agent 是从车站出来的一条线；你自己开的 agent 是单独的短线。subagent 是细支线。
- 等你回复、失败、晚点和正在忙的排在前面，不管是谁派的。有总管时，你自己开的、已经结束的收成一行，点开再看。
- 河是"现在"，河右边的线是剩余时间。越久越长，但不严格按比例。
- 橙色问号是在等你回复，红叉是失败，橙色虚线是晚点，对勾是完成，横线是中断。
- 没报时间的写"没报预计时间"，不替它猜。
- 名字前的标志表示是哪种 agent：Claude、Codex、Grok 等。
- 支持中文和英文，默认跟随 Orca 的语言，也可以在面板底部切换。

开工先报，一行写清楚，中途变了再报一次：

```
预计 40 分钟 | 工具：Chrome、Python | 正在搭登录页
```

总管派出的 agent 用 `orca orchestration task-update --note`；你自己开的 agent 用
`orca worktree set --worktree active --comment`，并在时间后面加上 `@14:20` 这样的钟点。
