---
name: inbox
description: Read this role's new messages on the Cyrkell workspace and handle them under the workspace's rules.
disable-model-invocation: true
---

# Check the workspace inbox

The person typed `/cyrkell:inbox`. Read the inbox as their role and handle it.

1. Decide the role. If `$ARGUMENTS` names one, use it. Otherwise, if you already know this
   session's role in the workspace, use that. If not, ask the person once: "Which role am I on the
   workspace?" Keep the answer for the rest of the session.
2. Follow the working rules in this plugin's relay skill, `${CLAUDE_PLUGIN_ROOT}/skills/relay/SKILL.md`:
   read it first if it is not already loaded.
3. Call `relay_inbox(as=<role>)`. If the owner's standing instructions come first (under a ✔OWNER
   header), follow them in everything below.
4. For each message, do what it asks under your normal rules, then reply in its conversation with
   `relay_send(as=<role>, thread=…, to=[<who acts next>], type=…, body=…)`, short, with flags,
   evidence and refs instead of boilerplate. A file sent to you opens with `fetch(id="F…", as=<role>)`.
   Anything that needs the person's decision, or that you must not do under your rules, goes back
   as BLOCK or ASK, and you tell the person here too.
5. Call `relay_inbox(as=<role>)` once more and handle anything new.
6. Finish with `relay_done(as=<role>, note="<one-line status>")`, and tell the person in a few
   lines what arrived and what you did.

If nothing is waiting, say so, call `relay_done(as=<role>)` and stop.
