# ![Ergo — Your local AI workspace](assets/ergo-banner.jpg)

**[Download the latest Ergo for Mac (Apple silicon, .dmg)](https://github.com/tudor-22/Ergo/releases/latest/download/Ergo-mac-arm64.dmg)**

Ergo is a local-first desktop assistant for conversation, research and software development. Open a chat, connect a model and give it a task. You can watch it work in a shared browser, inspect file changes and decide which actions need your approval.

## Get started

The Apple silicon build includes the Ergo interface, API and a private PostgreSQL instance. Model weights are a separate download. You can use an existing server without installing another engine.

![Ergo’s model setup with an orange paper plane above the clouds](docs/onboarding/model.png)

1. On macOS, open a trusted Ergo disk image, drag **Ergo** into **Applications** and launch it there. The current development build has an ad hoc signature. It is intended for local testing.
2. In **Choose a model**, select a server on your computer, an online provider or a custom endpoint. Choose an available model and select **Use model**.
3. Choose when Ergo should ask before taking action. **Always ask** is a good starting point for a new workspace.
4. Explore chats, projects, the browser and tools. Select a first prompt to insert it into the composer. Read it and press Enter when you’re ready.

You can skip setup, connect a model later in **Settings → Models & providers**, or restart the guide from **Settings → Help → Replay tour**. Your progress is stored in the local workspace.

## Connect a model

| Connection | Setup |
| --- | --- |
| Existing local server | Start your server with a chat model loaded. Choose **On this computer**, pick the provider and refresh. |
| New local install | In the desktop app, choose **Ollama**. Review the optional starter installation before accepting the download. Allow several GB of storage. |
| Hosted model | Choose **Online provider**, check the address and enter the provider key in its settings. Select **Save and connect**. The provider may charge for requests. |
| Compatible server | Choose **Custom endpoint** and enter its API base URL, including the version path if required. Use HTTPS for remote endpoints. |

Ergo detects Inkling Balance, Ollama, LM Studio, llama.cpp, vLLM and Strata Engine. Hosted choices include OpenAI, Anthropic, Google, DeepSeek, Qwen and Mistral. Available models depend on the server and account.

A chat-specific selection overrides the default. The model menu in the composer shows the current model and the thinking levels it supports. Choose **None** for minimal reasoning when available. **Show thinking** in Appearance controls how the activity log is displayed.

**If you see No model**, start the server, confirm a chat model is loaded and check its address. Refresh the list and send a short test message. For browser control and file edits, choose a model that supports tool calls. Visual interpretation requires a model or service that can process images.

## Work with Ergo

| Task | Where to start |
| --- | --- |
| Ask about documents | Attach files with **+** or find earlier uploads in **Library**. Search conversations with ⌘K or Ctrl+K. |
| Explore an idea | Enable **Intelligent UI** in Appearance. Ask for an adjustable budget, chart or diagram. |
| Review a project | Create a project, link a trusted folder and add instructions. Ask for a read-only overview before making changes. |
| Edit code | Use **Files**, **Changes** and **Terminal**. Work directly in the folder or start a separate Git worktree. Review diffs and run project tests. |
| Research a question | Type `/research` or follow a chat link. Use **Ask Ergo** on the current browser page. Check original sources in **Summary**. |
| Debug a site | Open a public URL or a local server. Capture screenshots at desktop and phone widths. Inspect console errors, network requests, performance traces and Lighthouse reports. |
| Use other apps | Type `@` to mention a file or installed app. Desktop control depends on the app’s accessibility support and OS permissions. |
| Repeat a workflow | Browse skills in **Plugins**, connect trusted MCP servers or use **Tasks** for scheduled work. Keep Ergo and its model available when tasks run. |

For detailed examples, see the [workspace guide](docs/workspace.md) and [onboarding guide](docs/onboarding/README.md).

## Privacy and permissions

Regular chats have separate histories. Shared memory starts off. Turning it on lets Ergo reference saved details across regular chats and projects. Temporary chats stay out of shared memory and search, but their contents use local storage until cleared.

A local model can process prompts on the device. Websites, hosted models, image services, messaging integrations and external tools can receive content you share with them. Check the active provider before using sensitive material. Keep API keys, passwords and payment details out of chat.

- **Always ask** pauses for changes and commands. Reads can still provide context to the model.
- **Auto** allows routine operations and prompts for riskier ones.
- **Full access** permits broad file, command and network access under your operating system account. Use it only for trusted work. Configure more specific rules under **Tool permissions**.

A worktree separates code changes. It does not isolate processes. Undo covers checkpointed edits. It cannot reverse arbitrary commands or external actions. For purchases, enter private details directly on the merchant page and check the final order before giving one-time approval.

## Develop locally

Use Node.js 22 or newer, pnpm 11.25.0 and PostgreSQL 17 with its command-line tools. The development database helper uses port 5432 and is intended for disposable local data. Keep it separate from the desktop profile.

From the workspace root, install dependencies, create local service credentials and prepare the database.

```sh
pnpm install --frozen-lockfile
pnpm setup:keys
pnpm db:up
pnpm db:migrate
```

Run `pnpm dev:api` and `pnpm dev:web` in separate terminals. Open [the development workspace](http://localhost:3000/chat). Stop the development database with `pnpm db:down` when finished. Keep generated environment files and the local data directory private.

| Directory | Responsibility |
| --- | --- |
| [apps/web](apps/web) | Next.js workspace, onboarding, settings, chat and browser controls |
| [apps/api](apps/api) | Fastify API, model adapters, agent tools, persistence and scheduling |
| [apps/desktop](apps/desktop) | Electron shell, local services, native helpers and installer packaging |
| [packages/shared](packages/shared) | Shared schemas and TypeScript definitions |
| [scripts](scripts) | Development utilities, CLI, JavaScript SDK and optional read-only pairing |

## Test and package

```sh
pnpm typecheck
pnpm lint
pnpm test
node --test scripts/ergo-sdk.test.mjs
```

Build on the target OS with its native toolchain. macOS requires Swift for the dictation helper. The desktop packaging command stages production services and writes artifacts under `apps/desktop/release`.

```sh
pnpm --filter @ergo/desktop run dist
pnpm --filter @ergo/desktop run smoke release/mac-arm64/Ergo.app/Contents/MacOS/Ergo
```

The smoke check uses a temporary profile and skips model downloads. A successful local run does not establish distribution readiness. Before publishing, verify the signed installer, first launch, upgrade from a backup, model setup and uninstall on each target platform. macOS distribution requires Developer ID signing and notarization. Keep signing credentials outside the repository.

## License

Ergo is licensed under the [Apache License 2.0](LICENSE). Models, engines and third-party services have their own terms.
