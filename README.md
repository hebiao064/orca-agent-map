# Agent Map

[中文说明](#中文说明)

Agent Map puts a transit map in Orca’s right sidebar. When several agents are running, look for the orange question mark. It tells you who’s waiting for an answer without opening every chat.

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/preview-dark.png">
    <img src="design/preview.png" width="620" alt="Example map with fictional agents. Payment flow is waiting for a decision, Package the release failed, and Store home page has two subagents.">
  </picture>
</p>

In this example, **Payment flow** has been waiting 12 minutes for an answer. Click it to go to its session and reply. Follow the blue line back to **Product lead** to see who assigned it. The logo tells you which agent is running the job.

By default you see the current workspace and its teams, including teammates working elsewhere. If the line at the top turns orange, someone in another workspace needs you. Click it to see everyone. **Hide finished** at the top leaves only unfinished work on the map.

The river marks the present. Track to the right shows roughly how much time is left. Once an estimate has passed, you see it next to how long the agent has really been running. A red × means failure, a check means done and a dash means stopped. When another agent takes over a task that failed or stopped, its line branches down from that mark. Click the ⓘ beside a task’s name for details, such as why the first one stopped. Agents you start yourself get separate lines. Thin branches are subagents, which disappear when Orca stops listing them.

## Install

Use Orca 1.4.291 or later.

```sh
orca plugin system on
orca plugin install hebiao064/orca-agent-map@main
```

Review the permissions and run the approval command Orca prints. The panel follows Orca’s language. Switch between English and Chinese at the bottom.

The plugin runs as a trusted worker. It uses `agent:read` to refresh status when agents change, `settings:own` for language and `storage:own` for what the map shows and the refresh interval. Local storage also keeps timing, tools and short progress notes for up to seven days after an agent disappears.

Clicking an agent takes you to its session in Orca. For a terminal that is the exact pane. For a chat it is the workspace, which opens on the tab you last used there. That is all the map does: you still answer questions, start jobs and stop agents in Orca. Opening sessions needs `workspace:write`, which would also let a plugin rename workspaces or open files. This one uses it only to open what you click.

The panel refreshes when agents report activity. You can also refresh by hand or set a timer for 1, 5, 15 or 30 minutes. The default is five minutes. Turning off the timer still leaves activity updates on. The worker reads status through `orca worktree ps`, `orca orchestration worker-list`, `orca orchestration dispatch-show` and `orca orchestration worker-show`.

The worker masks likely secrets, addresses and emails before display or storage. It keeps no chat history and sends nothing off the machine.

## Getting an estimate on the map

If a line shows how long an agent has been running instead of the time left, it hasn’t reported an estimate. Ask it to give the time remaining when it starts and update it if the plan changes.

A dispatched worker can put this in its task note.

```sh
orca orchestration task-update --note 'ETA 40m | tools: Chrome, Python | Building the login form'
```

If you opened the agent yourself, use the workspace comment. The timestamp keeps an old estimate from following you into a new task. With two independent agents active in one workspace, the map ignores the comment because it can’t tell who wrote it.

```sh
orca worktree set --worktree active --comment "ETA 40m @$(date +%H:%M) | tools: Chrome, Python | Building the login form"
```

For a subagent, start the description with the estimate, as in `~5m Compare home pages`.

## Update or remove

Find the key with `orca plugin list`. Installing with `@main` lets `orca plugin update <key>` follow the branch. Omit the ref to pin a commit. Use `orca plugin disable <key>` to turn it off or `orca plugin uninstall <key>` to remove it and its data.

To check a local checkout, run these in the repo root.

```sh
orca plugin check .
orca plugin test .
```

## License and credits

Agent Map is released under the [MIT License](LICENSE).

Agent logos come from [Lobe Icons](https://github.com/lobehub/lobe-icons) (Copyright (c) 2023 LobeHub), and the Chrome and Python logos from [Devicon](https://github.com/devicons/devicon) (Copyright (c) 2015 konpa). Both are under the [MIT License](src/panel/logos.LICENSE.txt). Grok, Cursor, OpenCode, Goose, Pi and Cline only publish black-and-white logos, so they stay black or white. The logos are trademarks of their owners.

## 中文说明

同时开了好几个 agent，哪个在等你回话？看 Orca 右侧栏的地铁图，先找橙色问号。上图里，做支付流程的 agent 已经等了 12 分钟，点一下就能跳到它的会话去回复。顺着蓝线往回看，就知道任务是谁派的。

默认只画当前工作区和同一团队的 agent，派到别处的队友也能看见。顶部那行字变橙色，说明其他工作区有人等你，点一下就能看全部。点顶部的“隐藏已完成”，图上就只留没做完的。

河是现在，右边的线越长，预计还要等得越久，长度只看个大概。超过预计时间的，会同时写出预计多久和已经进行了多久。红叉是失败，对勾是完成，横杠是中断。失败或中断的任务换了 agent 接着做，就会从那个红叉或横杠往下岔出一条新线。点标题右上角的 ⓘ，能看到原因和其他详情。名字前的图标能认出 Claude、Codex 或 Grok。自己开的 agent 单独走一条线，细岔线是子任务，Orca 不再列出它时，图上也就看不到了。

[安装命令](#install)需要 Orca 1.4.291 或更新版本。核对权限后，照 Orca 给的命令批准。界面默认跟随 Orca，底部能切换中英文。

**点一下 agent，就会跳到它在 Orca 里的会话。** 终端会跳到那一格，聊天会打开它所在的工作区，显示你上次停留的标签页。除此之外只看进度，回复、派活和停止任务都得回 Orca 操作。插件以受信任的 worker 运行，需要读取 agent 状态（`agent:read`）、打开会话（`workspace:write`，这项权限也能改工作区名字、打开文件，但插件只用它打开你点的会话）、保存语言偏好（`settings:own`），以及在本机记住显示范围、刷新间隔、时间、工具和简短的进度说明（`storage:own`）。这些记录在 agent 消失 7 天后清理。agent 有动静时地图会刷新，也可以手动刷新。定时刷新默认每 5 分钟一次，关掉后仍会跟着 agent 的活动更新。疑似密钥、邮箱和地址会先遮掉，不存聊天记录，也不往外发数据。

图上只写「已进行」多久，没写还要多久？说明 agent 没报预计时间。让 agent 开工时自己估一下还要多久，计划有变再更新。总管派出的 agent 把这行写进任务备注就行。

```sh
orca orchestration task-update --note '预计 40 分钟 | 工具：Chrome、Python | 正在搭登录页'
```

自己开的用[工作区备注](#getting-an-estimate-on-the-map)，带上当时的钟点，免得把旧备注当成新任务的预计时间。同一工作区里自己开的 agent 只有一个在忙时才会采用。子任务把 `~5m` 写在描述开头就行。
