# Ergo workspace

Open **New chat** to start with a separate history. Use **Search chats** (⌘K or Ctrl+K) for messages, pins and the archive. The menu beside each title handles renaming, moving, pinning, archiving, exporting and deleting. Use the pencil on your prompt to edit it or the reply’s **More reply options** menu to branch, retry or read aloud. Editing and retrying preserve the source chat and open a text branch. Reattach files from **Library** when you need their contents in a branch. The JSON export includes visible message text and roles. It excludes tool state, credentials, files and snapshots.

Create a project from the sidebar and optionally choose a local folder. Only link trusted code. Project instructions and AGENTS.md go into model context. The **Changes** panel can create a sibling Git worktree at HEAD. Uncommitted edits stay in the original folder. Returning to direct access keeps the worktree on disk. Review with `git worktree list`. A worktree separates file changes, but the terminal and agent still run with your account's operating system permissions. The editor checks the file revision on save. Save before changing chats or closing the panel. Undo and redo cover checkpointed tool writes. Shell commands, browser actions and external effects are outside those snapshots.

Open **Settings** from the profile menu. Search the popup or scroll its navigation list. Press Escape, click the backdrop or use the close button to return to the same chat. Use **Personalization** for shared memory, **Voice** for reading aloud, **Notifications** for sound and message previews, and **Tool permissions** for ordered rules. Memory starts off. Enabling it permits saved memories and history searches across regular chats. Temporary chats are hidden from search and excluded from shared memory. Their contents are stored locally until saved or cleared. On switching chats the app requests deletion. Closing the page attempts the same. An abandoned temporary chat expires after 24 hours of inactivity when the workspace is next loaded.

For the model's tools, use **Always ask**, **Auto** or **Full access**. Rules apply in order with the last match winning. Built-in hard denials take precedence. For example, use action `shell`, resource `*` and decision `deny` to block run_command. Use absolute paths for file rules. These controls apply to model calls. Typing into the terminal or saving from the editor is a direct action by the person using Ergo.

## Browser testing and interactive replies

Click a web link or bare domain such as **apple.com** in a message to open it in the current chat’s browser. The browser keeps its history when you follow another link. To enter an address yourself, choose **Browser** in the chat header. Enter a public HTTP or HTTPS address, a bare domain such as `example.com`, or a local server such as `localhost:3000`. Bare public domains default to HTTPS. Select **Ask Ergo** to prepare a message about the open page, then finish the request and send it. For example, ask it to follow a link, choose a dropdown option or take a screenshot. The agent uses the browser for this chat and may read page content or send it to the selected model. Only use a provider you trust with the page. Some sites require a login or restrict automated browsers. For a standalone page, ask Ergo to preview the HTML file in your workspace. You can also ask it to run the project tests, exercise a control, check the console, take screenshots at desktop and phone sizes, and fix any failures it can reproduce. The model decides which tools to call within the current permissions.

On wide displays, browser actions can open the panel automatically if no other panel is open. The panel shows the same Chromium session the agent drives. The browser fits the available panel by default and reflows when the window or drawer changes size. Use **Expand browser** for the whole window, **Mobile viewport** for a 390 × 844 phone check, and **Fit to panel** to restore responsive sizing. Click the preview to interact, use the camera to save a JPEG, and open **Diagnostics** for the console and testing tools. **Close panel** hides the view. **End session** shuts down that browser. A chat can retain captured screenshots even after the session ends. Treat previews like any running code and use trusted projects.

### Shopping in Browser

With tools enabled, tell Ergo which store, item, options and quantity you want. Ergo can inspect the current store, prepare a cart and ask about missing choices. The model can run locally while Browser connects to the merchant online.

When Ergo pauses, enter sign-in, delivery or payment information directly on the store page. Keep private details out of chat. Select **Continue** after finishing that step. Check the merchant, items, fees, recurring terms and total on the actual review page before selecting **Approve and place order**. This authorizes one submission, even in Full access. You can decline instead.

The checkout tool requires a recognizable final button, product and total. If it cannot verify the review, finish manually. If the store does not confirm an attempt, check your account before trying again.

### Diagnostics

- **Network** shows the latest requests for the active tab. Filter by method, URL or status. Expand a row for protocol, selected headers, cache state and timing. Preview up to 8,192 characters of small text responses on demand. Query strings and credentials are omitted from the URL column. Treat response previews as sensitive. The agent’s network tool returns metadata only.
- **Performance** records up to 30 seconds in the private chat browser. Start a trace, interact with the page and stop it. Review rendering time and long tasks or save the Chrome trace JSON. The recorder retains up to 50,000 complete events across the session and omits event arguments. External browser connections do not support tracing.
- **Lighthouse** runs the current HTTP or HTTPS URL in a fresh mobile browser profile, which makes a separate visit without the current login cookies. Save a JSON summary of scores, metrics and findings. A login screen may be audited if the target requires authentication.
- Ask the agent to use `browser_network`, `browser_trace` or `browser_lighthouse` for browser debugging. Tool permissions apply.
- **Files** runs the TypeScript language server for JavaScript and TypeScript, including JSX and TSX, and Pyright for Python on save. The agent receives the same feedback after `edit_file` or `write_file`. Checks cover the edited file up to 1 MB, report up to 12 errors or warnings and time out after 15 seconds. Run project tests and builds separately. Shell writes do not trigger this check.

### Reply activity

Click **Worked for** to inspect steps and open captured screenshots. **Settings → Appearance → Show thinking** expands the log by default. Image interpretation depends on the selected model or connected vision provider. Pixel statistics, page structure, broken images, horizontal overflow and console messages can still help when vision is unavailable. Use source code or computed styles for exact colors.

In **Appearance**, turn on **Intelligent UI** for interactive replies such as a calculator with adjustable inputs. In **Notifications**, background previews may show reply text on the lock screen. Enable notification permission in the browser or OS if required.

## Local model

On this Mac run `deepseek` and wait for the local server on port 8011. In Ergo choose **Settings → Models & providers → Inkling Balance**. Select the displayed model, then choose **None** under Thinking. The launcher presents the model as DeepSeek V4.1 Flash 1214 oQ4e and loads local Qwen4-35B-A3B files. This connects to the loopback chat-completions server without a hosted API key. The app does not start that external launcher itself.

To repeat the desktop test with this profile, start the server and run the following from the project directory.

```sh
pnpm --filter @ergo/desktop run stage
ERGO_TEST_INKLING=1 pnpm --filter @ergo/desktop run smoke
ERGO_TEST_INKLING=1 ERGO_SKIP_MODELS=1 pnpm --filter @ergo/desktop dev
```

The test flag selects the local server and saves reasoning effort as none. No Ollama download is required. A chat-specific selection overrides the default for that chat.

## Commands and integrations

The Commands panel reads JSON and JSONC under ~/.config/opencode and the linked root, plus Markdown commands under the global command directories and .opencode/commands. Local definitions take precedence over global ones. Use $ARGUMENTS or $1 for substitution. Unsupported settings are reported for manual review. Third-party plugin JavaScript is never executed by this importer. Browse installable skills in **Plugins → Browse and manage skills**. Use **Computer access** for MCP configuration and **Resources** for resource listing and reading.

The Summary panel lists links from the conversation. Treat them as links to review, not independently verified citations. Images requires a compatible local or HTTPS server that returns PNG data. The default is a local Stable Diffusion endpoint. An explicitly configured external endpoint receives image prompts.

## CLI and JavaScript SDK

Set ERGO_URL to the local web origin printed in the web log. The desktop app allocates a new port when restarted. A development server normally uses port 3000.

```sh
node scripts/ergo.mjs list
node scripts/ergo.mjs new
node scripts/ergo.mjs run CHAT_ID "Summarize the previous message"
node scripts/ergo.mjs export CHAT_ID > chat.json
node scripts/ergo.mjs import chat.json
node --test scripts/ergo-sdk.test.mjs
```

Import Ergo from scripts/ergo-sdk.mjs to consume stream events in Node 22+. Pass an AbortSignal to cancel. CLI tools default to off. ERGO_TOOLS=1 enables tools subject to current access rules and rejects unattended approval prompts.

Pairing is optional and read-only. Run `node scripts/ergo.mjs pair CHAT_ID` locally. Forward only the printed pairing port through your own authenticated SSH tunnel. Never expose the main app port. Send a POST to /v1/pair with the one-time code as a bearer token. Use the returned token for GET /v1/chat. The scope is one conversation's exported text. Pairing expires in one hour and Ctrl+C revokes access immediately.

## Release checks

Run pnpm typecheck, pnpm test, the SDK tests and desktop smoke on each target host. The macOS build currently uses a local ad-hoc signature. Distribution requires a Developer ID signature and notarization, a signed Windows build and a separate Linux installation test. Keep signing material outside this repository. Verify startup, migration of a copy of an existing profile, local inference, terminal native bindings and uninstall on each platform before publishing.
