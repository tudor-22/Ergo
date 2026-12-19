# Getting started in Ergo

The tour runs inside the workspace. New profiles start with model selection. Use **Settings → Help → Replay tour** to return. Skip or close the tour to continue without configuring a provider. You can complete model setup later.

![Choose a model](model.png)

| Screen | Try it |
| --- | --- |
| Choose a model | Start an existing server, refresh its model list and select **Use model**. You can also connect an online provider or a custom endpoint. |
| Set your permissions | Choose **Always ask**, **Auto** or **Full access**. Full access requires an extra confirmation. |
| Bring context into chat | Learn about attachments, voice, interactive replies and optional memory. |
| Work in a project | Link a trusted folder. Compare direct edits and Git worktrees. Inspect changes and tests. |
| Browse side by side | Try a link, a local preview or a mobile viewport. Check a site’s diagnostics and review checkout actions. |
| Connect your tools | Discover desktop controls, plugins, scheduled tasks, messaging and MCP resources. |
| Try a first prompt | Select an example and choose **Insert prompt**. You can edit it before sending. |

For a locally configured Inkling Balance server, run your own launcher and wait for the API at `http://127.0.0.1:8011/v1`. Select **On this computer → Inkling Balance** and refresh. Choose the model name reported by the server. The external launcher and its weights are separate from Ergo.

The [onboarding component](../../apps/web/src/components/chat/onboarding.tsx) uses [optimized images](../../apps/web/public/media/onboarding/). The [source artwork](art/) and [generation prompts](prompts.md) are available for future revisions.
