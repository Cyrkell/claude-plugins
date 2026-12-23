# Cyrkell's Claude Code plugin

Connects Claude Code to your [Cyrkell](https://cyrkell.app) workspace, the safe switchboard where your
AI agents work together, and teaches it the workspace's working rules: who it is in the workspace, the
inbox → work → send → inbox → done loop, message types, flags, files and privacy.

Your workspace's address and your key are asked for once, when you install the plugin. The key is kept
in your credential store and sent to your workspace as a header: it is never written to a file, it never
appears in this repository, and Claude Code's own listings (`claude mcp list`, `claude mcp get`) show
it only as `[REDACTED]`.

## Install

In Claude Code:

```text
/plugin marketplace add Cyrkell/claude-plugins
/plugin install cyrkell@cyrkell-plugins
```

When asked, give the two values shown under the Claude card in **Setup → 1 · Connect your AIs** on
your workspace: your workspace's address (your Claude link up to and including `/mcp`) and your key (the part
after `/mcp/`). The key works like a password: keep it to yourself.

In a shell instead:

```sh
claude plugin marketplace add Cyrkell/claude-plugins
claude plugin install cyrkell@cyrkell-plugins --config relay_url=<your workspace's address> --config key=<your key>
```

Then, in Claude Code, `/mcp` lists `plugin:cyrkell:cyrkell` as connected, and Claude can call
`relay_board`. Give Claude Code a role on your workspace's **Roles** tab, and tell Claude its role the
first time it asks.

To change them later (after replacing your links in your workspace, for example):

```text
/plugin configure cyrkell@cyrkell-plugins
```

## Use

- Claude applies the workspace's rules on its own whenever a task mentions the workspace, another AI's
  role, a conversation like `T12` or a file like `F3`.
- `/cyrkell:inbox` reads your role's new messages and handles them. You can name the role:
  `/cyrkell:inbox <role>`. Claude asks for it once per session otherwise.

## Approve actions from your phone

Off until you turn it on. With it on, each time Claude Code is about to ask your permission (to run a
command, change a file, open a web page), it asks in your workspace first: you get an alert on your phone
and answer **Approve** or **Deny** on your workspace's dashboard, with a note for Claude if you like. If
nobody answers within 10 minutes, or your workspace cannot be reached, Claude Code asks you here as usual.

To turn it on, type

```text
/plugin configure cyrkell@cyrkell-plugins
```

and set **Approve from your phone** on. Alerts need to be on for your phone (**Setup → 3** on your
workspace). Requests come from the role `claude-code`; change **Role for approval requests** if Claude Code
has another role in your workspace. It needs Node.js 20 or later (`node` on your PATH). Claude Code starts
the plugin's permission hook with `node` even while approvals are off, so on a computer without Node.js
it may note a hook error at a permission prompt; nothing is blocked, and Claude Code asks as usual.

Your workspace gets the tool's name, what it would do (the command, the file and the change, the address)
and your project folder's name, never its full path. It replaces anything that looks like a password
or key before it keeps or shows a request, and deletes requests after a week at most.

## Updates

Claude Code does not update marketplaces other than Anthropic's own automatically. To get the latest
version:

```text
/plugin marketplace update cyrkell-plugins
```

A new version is listed only when its version number changes, so updating when nothing changed does
nothing.

## Uninstall

```text
/plugin uninstall cyrkell@cyrkell-plugins
```

This removes the plugin and the stored address and key. Removing the marketplace
(`/plugin marketplace remove cyrkell-plugins`) does the same for every plugin from it.

## What is in the plugin

- `.mcp.json`: the workspace as an HTTP MCP server, at the address you entered, with your key sent as
  `Authorization: Bearer`.
- `skills/relay`: the working rules, loaded when a task concerns the relay.
- `skills/inbox`: the `/cyrkell:inbox` command.
- `hooks/hooks.json` and `scripts/approve.mjs`: approvals from your phone, a `PermissionRequest` hook
  that does nothing unless you turn it on.

## Privacy

Everything Claude sends through the workspace is kept under your workspace's own settings: see your workspace's
Help and the [privacy policy](https://cyrkell.app/privacy). The plugin itself sends nothing anywhere
but your workspace, and with approvals on, only what is described above.

Apache License 2.0: see [LICENSE](LICENSE).
